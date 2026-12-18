import React from 'react';
import { Box, Button, Flex, Loader, Typography } from '@strapi/design-system';
import { ArrowClockwise } from '@strapi/icons';

const preStyle = {
  margin: 0,
  fontFamily: 'SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: '12px',
  lineHeight: 1.5,
  whiteSpace: 'pre',
};

/**
 * Shows what the custom API returns for the current, unsaved settings.
 * state: { status: 'idle' | 'loading' | 'done' | 'error', result?, errors? }
 */
const PreviewCard = ({ state, onRefresh, canPreview }) => (
  <Box background="neutral0" hasRadius shadow="tableShadow" padding={6}>
    <Flex direction="column" alignItems="stretch" gap={4}>
      <Flex justifyContent="space-between" alignItems="flex-start" gap={2}>
        <Flex direction="column" alignItems="stretch" gap={1}>
          <Typography variant="delta" tag="h2">
            Response preview
          </Typography>
          <Typography variant="pi" textColor="neutral600">
            {state.status === 'done'
              ? `First ${state.result.meta.shown} of ${state.result.meta.total} published entries.`
              : 'Real data for the current settings, before you save.'}
          </Typography>
        </Flex>
        {canPreview && (
          <Button
            variant="tertiary"
            size="S"
            startIcon={<ArrowClockwise />}
            onClick={onRefresh}
            disabled={state.status === 'idle' || state.status === 'loading'}
          >
            Refresh
          </Button>
        )}
      </Flex>

      {!canPreview && (
        <Typography variant="pi" textColor="neutral600">
          You need the permission to create or update custom APIs to preview data.
        </Typography>
      )}
      {canPreview && state.status === 'idle' && (
        <Typography variant="pi" textColor="neutral600">
          Choose a content type and at least one field to see a preview.
        </Typography>
      )}
      {state.status === 'loading' && (
        <Flex justifyContent="center" padding={4}>
          <Loader small>Loading preview</Loader>
        </Flex>
      )}
      {state.status === 'error' && (
        <Box background="danger100" hasRadius padding={3}>
          {state.errors.map((message) => (
            <Typography key={message} tag="p" variant="pi" textColor="danger700">
              {message}
            </Typography>
          ))}
        </Box>
      )}
      {state.status === 'done' && (
        <Box background="neutral100" hasRadius padding={3} style={{ maxHeight: 520, overflow: 'auto' }}>
          <pre style={preStyle}>{JSON.stringify({ data: state.result.data }, null, 2)}</pre>
        </Box>
      )}
    </Flex>
  </Box>
);

export default PreviewCard;
