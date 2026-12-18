import React from 'react';
import { Box, Flex, IconButton, Typography } from '@strapi/design-system';
import { Duplicate, ExternalLink } from '@strapi/icons';
import { useNotification } from '@strapi/strapi/admin';
import { copyText, endpointUrl } from '../../utils/endpoint';

const codeStyle = {
  fontFamily: 'SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: '12px',
  wordBreak: 'break-all',
};

const STRING_TYPES = ['string', 'text', 'email', 'uid', 'enumeration'];
const NUMBER_TYPES = ['integer', 'biginteger', 'float', 'decimal'];

// Example query strings built from the fields this API actually returns.
function buildExamples(allFields) {
  const examples = [{ label: 'First page of 10', query: '?page=1&pageSize=10' }];
  const fields = allFields.filter((field) => field.name !== 'id' && field.name !== 'documentId');
  const text = fields.find((field) => STRING_TYPES.includes(field.type));
  const number = fields.find((field) => NUMBER_TYPES.includes(field.type));
  const sortable = number || fields.find((field) => field.name === 'createdAt') || text;
  if (text) examples.push({ label: `Filter on ${text.name}`, query: `?${text.name}[$containsi]=word` });
  if (number) examples.push({ label: `Filter on ${number.name}`, query: `?${number.name}[$gte]=10` });
  if (sortable) examples.push({ label: `Sort by ${sortable.name}, highest first`, query: `?sort=-${sortable.name}` });
  return examples;
}

// `shown` is the text on screen; `value` is what gets copied (the full URL).
const CopyRow = ({ label, value, shown = value, onCopy, href }) => (
  <Flex direction="column" alignItems="stretch" gap={1}>
    <Typography variant="pi" textColor="neutral600">
      {label}
    </Typography>
    <Flex gap={1} alignItems="center" background="neutral100" hasRadius paddingLeft={3} paddingRight={1} paddingTop={1} paddingBottom={1}>
      <Box style={{ flex: 1, minWidth: 0 }}>
        <code style={codeStyle}>{shown}</code>
      </Box>
      <IconButton label={`Copy: ${label}`} variant="ghost" onClick={() => onCopy(value)}>
        <Duplicate />
      </IconButton>
      {href && (
        <IconButton label="Open in a new tab" variant="ghost" onClick={() => window.open(href, '_blank', 'noopener')}>
          <ExternalLink />
        </IconButton>
      )}
    </Flex>
  </Flex>
);

/**
 * Where the custom API lives and how to call it.
 * `isLive` is true when the shown settings are saved, so the URL already serves them.
 */
const EndpointCard = ({ slug, isLive, isNew, fields }) => {
  const { toggleNotification } = useNotification();
  const url = slug ? endpointUrl(slug) : null;

  const onCopy = async (value) => {
    try {
      await copyText(value);
      toggleNotification({ type: 'success', message: 'Copied to the clipboard.' });
    } catch {
      toggleNotification({ type: 'warning', message: 'Could not copy. Select the text and copy it by hand.' });
    }
  };

  return (
    <Box background="neutral0" hasRadius shadow="tableShadow" padding={6}>
      <Flex direction="column" alignItems="stretch" gap={4}>
        <Flex direction="column" alignItems="stretch" gap={1}>
          <Typography variant="delta" tag="h2">
            Endpoint
          </Typography>
          <Typography variant="pi" textColor="neutral600">
            {isNew
              ? 'The endpoint goes live when you save.'
              : isLive
                ? 'Live. Anyone can read this URL without logging in.'
                : 'Save to apply your changes to this URL.'}
          </Typography>
        </Flex>

        {url ? (
          <>
            <CopyRow label="GET" value={url} onCopy={onCopy} href={isLive ? url : undefined} />
            <Typography variant="sigma" textColor="neutral600">
              Examples
            </Typography>
            {buildExamples(fields).map((example) => (
              <CopyRow
                key={example.query}
                label={example.label}
                value={`${url}${example.query}`}
                shown={example.query}
                onCopy={onCopy}
                href={isLive ? `${url}${example.query}` : undefined}
              />
            ))}
            <CopyRow
              label="Every filter, sort and paging option, as JSON"
              value={`${url}/filters`}
              shown="/filters"
              onCopy={onCopy}
              href={isLive ? `${url}/filters` : undefined}
            />
          </>
        ) : (
          <Typography variant="pi" textColor="neutral600">
            Enter a slug to see the URL.
          </Typography>
        )}

        <Box background="neutral100" hasRadius padding={3}>
          <Typography variant="pi" textColor="neutral700">
            Read-only and public. Returns only published entries. Private and password fields are never included.
            Filters and sorting work on the selected fields of the content type itself.
          </Typography>
        </Box>
      </Flex>
    </Box>
  );
};

export default EndpointCard;
