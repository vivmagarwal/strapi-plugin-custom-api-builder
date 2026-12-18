/**
 * Filter utilities for Custom API Builder
 * Provides safe filtering capabilities for generated API endpoints
 */

// Query keys that control paging and sorting, never filters. A field with one of these
// names can still be filtered with the long form: ?filters[page][$eq]=1
const RESERVED_QUERY_KEYS = new Set([
  'sort', 'page', 'pageSize', 'pagesize', 'pagination', 'offset', 'limit', 'skip', 'take', 'filters',
]);

/**
 * Parse query parameters into Strapi v5 filter format.
 * Koa parses brackets, so `?price[$gt]=10` arrives as `{ price: { $gt: '10' } }`.
 * Both `?price[$gt]=10` and Strapi's own `?filters[price][$gt]=10` are accepted.
 * Only fields in `availableFields` can be filtered; everything else is ignored.
 * @param {Object} query - Parsed query parameters from the request
 * @param {Array} availableFields - Fields allowed for filtering (strings or { name })
 * @returns {Object} - Filters in Strapi v5 format
 */
function parseFilters(query, availableFields = []) {
  const filters = {};
  if (!query || typeof query !== 'object') {
    return filters;
  }

  const fieldSet = new Set(availableFields.map(field =>
    typeof field === 'string' ? field : field.name
  ));

  const entries = Object.entries(query).filter(([key]) => !RESERVED_QUERY_KEYS.has(key));
  if (query.filters && typeof query.filters === 'object' && !Array.isArray(query.filters)) {
    entries.push(...Object.entries(query.filters));
  }

  for (const [fieldName, raw] of entries) {
    if (!fieldSet.has(fieldName)) continue;

    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      // Operator form: { $gt: '10' }
      for (const [key, value] of Object.entries(raw)) {
        const operator = key.replace(/^\$/, '');
        const parsed = parseFilterValue(value, operator);
        if (isValidOperator(operator) && parsed !== undefined) {
          filters[fieldName] = { ...filters[fieldName], [`$${operator}`]: parsed };
        }
      }
    } else if (Array.isArray(raw)) {
      // Repeated key: ?title=a&title=b
      const parsed = parseFilterValue(raw, 'in');
      if (parsed !== undefined) filters[fieldName] = { $in: parsed };
    } else {
      const parsed = parseFilterValue(raw, 'eq');
      if (parsed !== undefined) filters[fieldName] = { $eq: parsed };
    }
  }

  return filters;
}

const NUMBER_TYPES = new Set(['integer', 'biginteger', 'float', 'decimal']);

/**
 * Finds filter values that do not fit the field's type, such as ?price[$gt]=abc.
 * The database would reject them with a server error, so the caller gets a clear 400 instead.
 * @param {Object} filters - Output of parseFilters
 * @param {Array} availableFields - Fields with { name, type }
 * @returns {Array<string>} - One message per bad value; empty when all values fit
 */
function findInvalidFilterValues(filters, availableFields = []) {
  const types = new Map(availableFields.map(field => [field.name, field.type]));
  const isNumber = (v) => (typeof v === 'number' && Number.isFinite(v)) ||
    (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
  const errors = [];

  for (const [fieldName, operators] of Object.entries(filters)) {
    if (!NUMBER_TYPES.has(types.get(fieldName))) continue;
    for (const [operator, value] of Object.entries(operators)) {
      if (operator === '$null' || operator === '$notNull' || value === null) continue;
      const values = Array.isArray(value) ? value : [value];
      if (!values.every(isNumber)) {
        errors.push(`"${fieldName}" is a number field; ${operator} needs a number.`);
      }
    }
  }
  return errors;
}

/**
 * Validate if an operator is allowed
 * @param {string} operator - The filter operator to validate
 * @returns {boolean} - Whether the operator is valid
 */
function isValidOperator(operator) {
  const allowedOperators = [
    'eq', 'ne', 'gt', 'gte', 'lt', 'lte',
    'in', 'notIn', 'contains', 'notContains',
    'containsi', 'notContainsi', 'startsWith',
    'endsWith', 'null', 'notNull'
  ];
  
  return allowedOperators.includes(operator);
}

/**
 * Parse and sanitize filter values
 * @param {string|Array} value - Raw filter value
 * @param {string} operator - Filter operator
 * @returns {any} - Parsed filter value, or undefined when the value is not usable
 */
function parseFilterValue(value, operator) {
  if (value === null || value === undefined) {
    return null;
  }

  // Only plain values come from a query string; anything nested is not a valid filter value.
  const isPlain = (v) => ['string', 'number', 'boolean'].includes(typeof v);
  if (Array.isArray(value) ? !value.every(isPlain) : !isPlain(value)) {
    return undefined;
  }

  // Handle array operators (in, notIn)
  if (['in', 'notIn'].includes(operator)) {
    if (typeof value === 'string') {
      return value.split(',').map(v => v.trim()).filter(v => v.length > 0);
    }
    return Array.isArray(value) ? value : [value];
  }

  if (Array.isArray(value)) {
    return undefined;
  }

  // Handle boolean-like values
  if (typeof value === 'string') {
    if (value.toLowerCase() === 'true') return true;
    if (value.toLowerCase() === 'false') return false;
    if (value.toLowerCase() === 'null') return null;
  }

  // Handle numeric values for comparison operators
  if (['gt', 'gte', 'lt', 'lte'].includes(operator)) {
    const numValue = Number(value);
    if (!isNaN(numValue)) {
      return numValue;
    }
  }

  // Return string value for text-based operators
  return value;
}

/**
 * Build comprehensive filter documentation for an API
 * @param {Array} fields - Available fields for filtering
 * @returns {Object} - Filter documentation object
 */
function buildFilterDocumentation(fields) {
  const fieldExamples = {};
  
  fields.forEach(field => {
    const fieldName = typeof field === 'string' ? field : field.name;
    const fieldType = typeof field === 'object' ? field.type : 'string';
    
    fieldExamples[fieldName] = {
      type: fieldType,
      examples: generateFieldExamples(fieldName, fieldType)
    };
  });

  return {
    description: 'Filter results using query parameters',
    syntax: {
      simple: '?fieldName=value',
      operator: '?fieldName[$operator]=value',
      multiple: '?field1=value1&field2[$gt]=value2'
    },
    operators: {
      '$eq': 'Equal to (default)',
      '$ne': 'Not equal to',
      '$gt': 'Greater than',
      '$gte': 'Greater than or equal',
      '$lt': 'Less than',
      '$lte': 'Less than or equal',
      '$in': 'In array (comma-separated)',
      '$notIn': 'Not in array (comma-separated)',
      '$contains': 'Contains (case-sensitive)',
      '$notContains': 'Does not contain (case-sensitive)',
      '$containsi': 'Contains (case-insensitive)',
      '$notContainsi': 'Does not contain (case-insensitive)',
      '$startsWith': 'Starts with',
      '$endsWith': 'Ends with',
      '$null': 'Is null (use true/false)',
      '$notNull': 'Is not null (use true/false)'
    },
    fields: fieldExamples
  };
}

/**
 * Generate example filter queries for a field
 * @param {string} fieldName - Name of the field
 * @param {string} fieldType - Type of the field
 * @returns {Array} - Array of example queries
 */
function generateFieldExamples(fieldName, fieldType) {
  const examples = [
    `?${fieldName}=example`,
    `?${fieldName}[$ne]=unwanted`
  ];

  switch (fieldType) {
    case 'string':
    case 'text':
    case 'richtext':
      examples.push(
        `?${fieldName}[$contains]=search`,
        `?${fieldName}[$containsi]=Search`,
        `?${fieldName}[$startsWith]=prefix`
      );
      break;
      
    case 'integer':
    case 'biginteger':
    case 'float':
    case 'decimal':
      examples.push(
        `?${fieldName}[$gt]=100`,
        `?${fieldName}[$gte]=50`,
        `?${fieldName}[$lt]=200`,
        `?${fieldName}[$in]=10,20,30`
      );
      break;
      
    case 'boolean':
      examples.push(
        `?${fieldName}=true`,
        `?${fieldName}=false`
      );
      break;
      
    case 'date':
    case 'datetime':
      examples.push(
        `?${fieldName}[$gt]=2023-01-01`,
        `?${fieldName}[$gte]=2023-01-01T00:00:00Z`,
        `?${fieldName}[$lt]=2024-01-01`
      );
      break;
      
    case 'enumeration':
      examples.push(
        `?${fieldName}[$in]=option1,option2`,
        `?${fieldName}[$notIn]=excluded`
      );
      break;
  }

  return examples;
}

/**
 * Validate filters against available fields and their types
 * @param {Object} filters - Parsed filters
 * @param {Array} fields - Available field definitions
 * @returns {Object} - Validation result with errors
 */
function validateFilters(filters, fields) {
  const errors = [];
  const warnings = [];
  
  const fieldMap = new Map();
  fields.forEach(field => {
    const fieldName = typeof field === 'string' ? field : field.name;
    const fieldType = typeof field === 'object' ? field.type : 'string';
    fieldMap.set(fieldName, { name: fieldName, type: fieldType, ...field });
  });

  Object.keys(filters).forEach(fieldName => {
    if (!fieldMap.has(fieldName)) {
      errors.push(`Field "${fieldName}" is not available for filtering`);
      return;
    }

    const fieldDef = fieldMap.get(fieldName);
    const fieldFilters = filters[fieldName];

    Object.keys(fieldFilters).forEach(operator => {
      // Validate operator compatibility with field type
      const compatibilityCheck = checkOperatorCompatibility(operator, fieldDef.type);
      if (!compatibilityCheck.compatible) {
        warnings.push(`Operator "${operator}" may not work well with field "${fieldName}" of type "${fieldDef.type}": ${compatibilityCheck.reason}`);
      }
    });
  });

  return {
    isValid: errors.length === 0,
    errors,
    warnings
  };
}

/**
 * Check if an operator is compatible with a field type
 * @param {string} operator - Filter operator
 * @param {string} fieldType - Field type
 * @returns {Object} - Compatibility result
 */
function checkOperatorCompatibility(operator, fieldType) {
  const numericTypes = ['integer', 'biginteger', 'float', 'decimal'];
  const textTypes = ['string', 'text', 'richtext', 'email', 'password'];
  const dateTypes = ['date', 'datetime', 'time'];

  const compatibilityMap = {
    '$gt': [...numericTypes, ...dateTypes],
    '$gte': [...numericTypes, ...dateTypes],
    '$lt': [...numericTypes, ...dateTypes],
    '$lte': [...numericTypes, ...dateTypes],
    '$contains': textTypes,
    '$notContains': textTypes,
    '$containsi': textTypes,
    '$notContainsi': textTypes,
    '$startsWith': textTypes,
    '$endsWith': textTypes
  };

  const compatibleTypes = compatibilityMap[operator];
  if (compatibleTypes && !compatibleTypes.includes(fieldType)) {
    return {
      compatible: false,
      reason: `Expected field types: ${compatibleTypes.join(', ')}, got: ${fieldType}`
    };
  }

  return { compatible: true };
}

module.exports = {
  parseFilters,
  findInvalidFilterValues,
  isValidOperator,
  parseFilterValue,
  buildFilterDocumentation,
  generateFieldExamples,
  validateFilters,
  checkOperatorCompatibility
};