import React from 'react';
import { Badge, Box, Checkbox, Flex, Grid, Typography } from '@strapi/design-system';
import { ChevronDown, ChevronRight } from '@strapi/icons';
import { MAX_DEPTH, countUnder } from '../../utils/selection';

const SECTIONS = [
  { kind: 'fields', label: 'Fields' },
  { kind: 'media', label: 'Media' },
  { kind: 'components', label: 'Components' },
  { kind: 'dynamiczones', label: 'Dynamic zones' },
];

const matches = (name, search) => !search || name.toLowerCase().includes(search.toLowerCase());

/**
 * Checkbox tree of one content type and, on demand, the content types it relates to.
 * `selection` is a Set of dotted paths; `open` is a Set of relation paths that are expanded.
 */
const FieldTree = ({ schemas, uid, selection, onChange, open, onToggleOpen, search = '', disabled = false }) => (
  <Group
    schemas={schemas}
    uid={uid}
    prefix=""
    depth={0}
    selection={selection}
    onChange={onChange}
    open={open}
    onToggleOpen={onToggleOpen}
    search={search}
    disabled={disabled}
  />
);

const Group = ({ schemas, uid, prefix, depth, selection, onChange, open, onToggleOpen, search, disabled }) => {
  const schema = schemas[uid];
  if (!schema) return null;

  const names = Object.keys(schema.attributes);
  const leaves = names.filter((name) => schema.attributes[name].kind !== 'relation' && matches(name, search));
  const relations = names.filter((name) => schema.attributes[name].kind === 'relation');
  const leafPaths = leaves.map((name) => prefix + name);
  const selectedLeaves = leafPaths.filter((path) => selection.has(path)).length;

  const setMany = (paths, checked) => {
    const next = new Set(selection);
    paths.forEach((path) => (checked ? next.add(path) : next.delete(path)));
    onChange(next);
  };

  const toggle = (path) => setMany([path], !selection.has(path));

  return (
    <Flex direction="column" alignItems="stretch" gap={4}>
      {leaves.length > 0 && (
        <Flex justifyContent="space-between" alignItems="center">
          <Checkbox
            disabled={disabled}
            checked={selectedLeaves === 0 ? false : selectedLeaves === leafPaths.length ? true : 'indeterminate'}
            onCheckedChange={(checked) => setMany(leafPaths, checked === true)}
          >
            <Typography fontWeight="semiBold">
              {search ? 'All matching fields' : 'All fields'}
            </Typography>
          </Checkbox>
          <Typography variant="pi" textColor="neutral600">
            {selectedLeaves} of {leafPaths.length} selected
          </Typography>
        </Flex>
      )}

      {SECTIONS.map(({ kind, label }) => {
        const items = leaves.filter((name) => schema.attributes[name].kind === kind);
        if (items.length === 0) return null;
        return (
          <Box key={kind}>
            <Box paddingBottom={2}>
              <Typography variant="sigma" textColor="neutral600">
                {label}
              </Typography>
            </Box>
            <Grid.Root gap={2}>
              {items.map((name) => (
                <Grid.Item key={name} col={4} s={6} xs={12}>
                  <Checkbox
                    disabled={disabled}
                    checked={selection.has(prefix + name)}
                    onCheckedChange={() => toggle(prefix + name)}
                  >
                    <Typography>{name}</Typography>{' '}
                    <Typography variant="pi" textColor="neutral500">
                      {schema.attributes[name].type}
                    </Typography>
                  </Checkbox>
                </Grid.Item>
              ))}
            </Grid.Root>
          </Box>
        );
      })}

      {leaves.length === 0 && search && (
        <Typography variant="pi" textColor="neutral600">
          No field of {schema.displayName} matches “{search}”.
        </Typography>
      )}

      {relations.length > 0 && (
        <Box>
          <Box paddingBottom={2}>
            <Typography variant="sigma" textColor="neutral600">
              Relations
            </Typography>
          </Box>
          <Flex direction="column" alignItems="stretch" gap={2}>
            {relations.map((name) => (
              <Relation
                key={name}
                name={name}
                schemas={schemas}
                attribute={schema.attributes[name]}
                prefix={prefix}
                depth={depth}
                selection={selection}
                onChange={onChange}
                open={open}
                onToggleOpen={onToggleOpen}
                search={search}
                disabled={disabled}
              />
            ))}
          </Flex>
        </Box>
      )}
    </Flex>
  );
};

const Relation = ({ name, schemas, attribute, prefix, depth, selection, onChange, open, onToggleOpen, search, disabled }) => {
  const path = prefix + name;
  const isOpen = open.has(path);
  const target = schemas[attribute.target];
  const selectedCount = countUnder(selection, `${path}.`);
  const tooDeep = depth + 1 > MAX_DEPTH;
  const many = /Many$/.test(attribute.relation || '');

  return (
    <Box borderColor="neutral200" borderStyle="solid" borderWidth="1px" hasRadius background="neutral0">
      <button
        type="button"
        onClick={() => !tooDeep && onToggleOpen(path)}
        aria-expanded={isOpen}
        disabled={tooDeep}
        style={{
          all: 'unset',
          boxSizing: 'border-box',
          width: '100%',
          cursor: tooDeep ? 'not-allowed' : 'pointer',
          padding: '12px 16px',
        }}
      >
        <Flex gap={3} alignItems="center">
          {isOpen ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
          <Typography fontWeight="semiBold">{name}</Typography>
          <Typography variant="pi" textColor="neutral600">
            {many ? 'many' : 'one'} {target?.displayName || attribute.target}
          </Typography>
          {selectedCount > 0 && <Badge active>{selectedCount} selected</Badge>}
          {tooDeep && (
            <Typography variant="pi" textColor="neutral500">
              Maximum depth reached
            </Typography>
          )}
        </Flex>
      </button>
      {isOpen && (
        <Box padding={4} paddingTop={2} background={depth % 2 === 0 ? 'neutral100' : 'neutral0'} hasRadius>
          <Group
            schemas={schemas}
            uid={attribute.target}
            prefix={`${path}.`}
            depth={depth + 1}
            selection={selection}
            onChange={onChange}
            open={open}
            onToggleOpen={onToggleOpen}
            search={search}
            disabled={disabled}
          />
        </Box>
      )}
    </Box>
  );
};

export default FieldTree;
