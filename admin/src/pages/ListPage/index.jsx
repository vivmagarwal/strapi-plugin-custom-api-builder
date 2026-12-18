import React, { useCallback, useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Badge,
  Box,
  Button,
  Dialog,
  EmptyStateLayout,
  Flex,
  IconButton,
  LinkButton,
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  Typography,
  VisuallyHidden,
} from '@strapi/design-system';
import { Duplicate, ExternalLink, Pencil, Plus, Trash, WarningCircle } from '@strapi/icons';
import { ConfirmDialog, Layouts, Page, useNotification, useRBAC } from '@strapi/strapi/admin';
import customApiRequest from '../../api/custom-api';
import { Illo } from '../../components/Illo/index.jsx';
import { PERMISSIONS } from '../../permissions';
import { copyText, endpointUrl } from '../../utils/endpoint';
import { getErrorMessages } from '../../utils/errors';

const codeStyle = { fontFamily: 'SFMono-Regular, Menlo, Consolas, monospace', fontSize: '12px' };

const ListPage = () => {
  const navigate = useNavigate();
  const { toggleNotification } = useNotification();
  const {
    allowedActions: { canCreate, canUpdate, canDelete },
  } = useRBAC(PERMISSIONS);

  const [state, setState] = useState({ status: 'loading', apis: [], contentTypeCount: 0 });
  const [toDelete, setToDelete] = useState(null);

  const load = useCallback(async () => {
    try {
      const [apis, contentTypes] = await Promise.all([
        customApiRequest.getAllCustomApis(),
        customApiRequest.getAllContentTypes(),
      ]);
      setState({ status: 'done', apis, contentTypeCount: contentTypes.length });
    } catch (error) {
      setState({ status: 'error', apis: [], contentTypeCount: 0, errors: getErrorMessages(error) });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onCopy = async (slug) => {
    try {
      await copyText(endpointUrl(slug));
      toggleNotification({ type: 'success', message: 'Endpoint URL copied.' });
    } catch {
      toggleNotification({ type: 'warning', message: 'Could not copy the URL.' });
    }
  };

  const onConfirmDelete = async () => {
    const api = toDelete;
    setToDelete(null);
    try {
      await customApiRequest.deleteCustomApi(api.documentId);
      toggleNotification({ type: 'success', message: `Deleted “${api.name}”. /custom-api/${api.slug} no longer exists.` });
      load();
    } catch (error) {
      toggleNotification({ type: 'danger', message: getErrorMessages(error).join(' ') });
    }
  };

  if (state.status === 'loading') return <Page.Loading />;
  if (state.status === 'error') return <Page.Error />;

  const { apis, contentTypeCount } = state;
  const needAttention = apis.filter((api) => api.issues && api.issues.length > 0).length;
  const createButton = canCreate ? (
    <Button startIcon={<Plus />} onClick={() => navigate('create')} disabled={contentTypeCount === 0}>
      Create custom API
    </Button>
  ) : null;

  return (
    <Page.Main>
      <Page.Title>Custom API Builder</Page.Title>
      <Layouts.Header
        title="Custom API Builder"
        subtitle={
          apis.length === 0
            ? 'Build read-only public endpoints from your content, with only the fields you choose.'
            : `${apis.length} custom API${apis.length === 1 ? '' : 's'}${needAttention ? ` · ${needAttention} need${needAttention === 1 ? 's' : ''} attention` : ''}`
        }
        primaryAction={createButton}
      />
      <Layouts.Content>
        {apis.length === 0 ? (
          contentTypeCount === 0 ? (
            <EmptyStateLayout
              icon={<Illo />}
              content="A custom API reads from a collection type. Create one in the Content-Type Builder first."
              action={
                <LinkButton variant="secondary" tag={NavLink} to="/plugins/content-type-builder" startIcon={<Plus />}>
                  Open Content-Type Builder
                </LinkButton>
              }
            />
          ) : (
            <EmptyStateLayout
              icon={<Illo />}
              content="No custom APIs yet. Pick a content type, tick the fields you want, and get a public endpoint."
              action={
                canCreate ? (
                  <Button variant="secondary" startIcon={<Plus />} onClick={() => navigate('create')}>
                    Create your first custom API
                  </Button>
                ) : undefined
              }
            />
          )
        ) : (
          <Table colCount={5} rowCount={apis.length + 1}>
            <Thead>
              <Tr>
                <Th>
                  <Typography variant="sigma">Name</Typography>
                </Th>
                <Th>
                  <Typography variant="sigma">Content type</Typography>
                </Th>
                <Th>
                  <Typography variant="sigma">Endpoint</Typography>
                </Th>
                <Th>
                  <Typography variant="sigma">Selected</Typography>
                </Th>
                <Th>
                  <VisuallyHidden>Actions</VisuallyHidden>
                </Th>
              </Tr>
            </Thead>
            <Tbody>
              {apis.map((api) => {
                const hasIssues = api.issues && api.issues.length > 0;
                return (
                  <Tr
                    key={api.documentId}
                    onClick={() => navigate(api.documentId)}
                    style={{ cursor: 'pointer' }}
                  >
                    <Td>
                      <Flex direction="column" alignItems="flex-start" gap={1}>
                        <Typography fontWeight="semiBold" textColor="neutral800">
                          {api.name}
                        </Typography>
                        {hasIssues && (
                          <Flex gap={1} alignItems="center">
                            <WarningCircle fill="danger600" width="1.2rem" height="1.2rem" aria-hidden />
                            <Typography variant="pi" textColor="danger600">
                              Needs attention: {api.issues[0]}
                              {api.issues.length > 1 ? ` (+${api.issues.length - 1} more)` : ''}
                            </Typography>
                          </Flex>
                        )}
                      </Flex>
                    </Td>
                    <Td>
                      <Typography textColor="neutral800">{api.selectedContentType?.displayName || '-'}</Typography>
                    </Td>
                    <Td onClick={(event) => event.stopPropagation()}>
                      <Flex gap={1} alignItems="center">
                        <code style={codeStyle}>/custom-api/{api.slug}</code>
                        <IconButton label="Copy endpoint URL" variant="ghost" onClick={() => onCopy(api.slug)}>
                          <Duplicate />
                        </IconButton>
                        <IconButton
                          label="Open endpoint in a new tab"
                          variant="ghost"
                          onClick={() => window.open(endpointUrl(api.slug), '_blank', 'noopener')}
                        >
                          <ExternalLink />
                        </IconButton>
                      </Flex>
                    </Td>
                    <Td>
                      <Badge>{api.fieldCount}</Badge>
                    </Td>
                    <Td onClick={(event) => event.stopPropagation()}>
                      <Flex justifyContent="flex-end" gap={1}>
                        <IconButton
                          label={canUpdate ? `Edit ${api.name}` : `View ${api.name}`}
                          variant="ghost"
                          onClick={() => navigate(api.documentId)}
                        >
                          <Pencil />
                        </IconButton>
                        {canDelete && (
                          <IconButton label={`Delete ${api.name}`} variant="ghost" onClick={() => setToDelete(api)}>
                            <Trash />
                          </IconButton>
                        )}
                      </Flex>
                    </Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        )}
      </Layouts.Content>

      <Dialog.Root open={Boolean(toDelete)} onOpenChange={(open) => !open && setToDelete(null)}>
        <ConfirmDialog onConfirm={onConfirmDelete} title="Delete custom API?">
          {toDelete
            ? `“${toDelete.name}” will be deleted and /custom-api/${toDelete.slug} will stop working for everyone who uses it.`
            : ''}
        </ConfirmDialog>
      </Dialog.Root>
    </Page.Main>
  );
};

export default ListPage;
