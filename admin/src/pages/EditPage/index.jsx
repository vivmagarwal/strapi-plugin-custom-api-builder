import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router-dom';
import {
  Box,
  Button,
  Field,
  Flex,
  Grid,
  Link,
  SingleSelect,
  SingleSelectOption,
  TextInput,
  Typography,
} from '@strapi/design-system';
import { ArrowLeft, Check, Search } from '@strapi/icons';
import { Layouts, Page, useNotification, useRBAC } from '@strapi/strapi/admin';
import customApiRequest from '../../api/custom-api';
import EndpointCard from '../../components/EndpointCard/index.jsx';
import FieldTree from '../../components/FieldTree/index.jsx';
import PreviewCard from '../../components/PreviewCard/index.jsx';
import { PERMISSIONS } from '../../permissions';
import { getErrorMessages } from '../../utils/errors';
import {
  defaultSelection,
  relationPathsOf,
  selectionToStructure,
  structureToSelection,
  toSchemaMap,
} from '../../utils/selection';
import { slugFormatError, slugify } from '../../utils/slug';

const card = { background: 'neutral0', hasRadius: true, shadow: 'tableShadow', padding: 6 };

const snapshotOf = ({ name, slug, uid, selection }) =>
  JSON.stringify({ name: name.trim(), slug, uid, selection: [...selection].sort() });

// Asks the server whether a slug is free, after the user stops typing.
function useSlugCheck(slug, excludeId) {
  const [check, setCheck] = useState({ status: 'idle', message: null });
  useEffect(() => {
    const formatError = slugFormatError(slug);
    if (formatError) {
      setCheck({ status: slug ? 'error' : 'idle', message: slug ? formatError : null });
      return undefined;
    }
    setCheck({ status: 'checking', message: null });
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const result = await customApiRequest.validateSlug(slug, excludeId);
        if (cancelled) return;
        const ok = result.isValid && result.isUnique;
        setCheck({ status: ok ? 'ok' : 'error', message: ok ? null : result.error });
      } catch (error) {
        if (!cancelled) setCheck({ status: 'error', message: getErrorMessages(error)[0] });
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [slug, excludeId]);
  return check;
}

// Shows what the current, unsaved settings return. Runs again shortly after each change.
function usePreview({ enabled, name, uid, selection, schemas, refreshKey }) {
  const [state, setState] = useState({ status: 'idle' });
  useEffect(() => {
    if (!enabled || !uid || selection.size === 0 || !schemas) {
      setState({ status: 'idle' });
      return undefined;
    }
    setState({ status: 'loading' });
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const result = await customApiRequest.preview({
          name: name || 'preview',
          selectedContentType: { uid },
          structure: selectionToStructure(selection, schemas, uid),
        });
        if (!cancelled) setState({ status: 'done', result });
      } catch (error) {
        if (!cancelled) setState({ status: 'error', errors: getErrorMessages(error) });
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // name is only a label for the server; changing it does not change the data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, uid, selection, schemas, refreshKey]);
  return state;
}

const EditPage = () => {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const { toggleNotification } = useNotification();
  const {
    isLoading: isLoadingPermissions,
    allowedActions: { canCreate, canUpdate },
  } = useRBAC(PERMISSIONS);
  const canSave = isNew ? canCreate : canUpdate;
  const canPreview = canCreate || canUpdate;

  const [status, setStatus] = useState('loading');
  const [schemas, setSchemas] = useState(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(!isNew);
  const [uid, setUid] = useState('');
  const [selection, setSelection] = useState(() => new Set());
  const [open, setOpen] = useState(() => new Set());
  const [search, setSearch] = useState('');
  const [storedIssues, setStoredIssues] = useState([]);
  const [saved, setSaved] = useState(null); // snapshot of the last saved settings
  const [showErrors, setShowErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const loadedFor = useRef(null);

  // Load the content types and, when editing, the saved custom API.
  useEffect(() => {
    if (loadedFor.current === (id || 'new')) return;
    loadedFor.current = id || 'new';
    (async () => {
      try {
        const [contentTypes, api] = await Promise.all([
          customApiRequest.getAllContentTypes(),
          isNew ? null : customApiRequest.getCustomApiById(id),
        ]);
        const map = toSchemaMap(contentTypes);
        setSchemas(map);
        if (api) {
          const apiUid = api.selectedContentType?.uid || '';
          const apiSelection = map[apiUid] ? structureToSelection(api.structure, map, apiUid) : new Set();
          setName(api.name);
          setSlug(api.slug);
          setUid(map[apiUid] ? apiUid : '');
          setSelection(apiSelection);
          setOpen(relationPathsOf(apiSelection));
          setStoredIssues(api.issues || []);
          // A definition with problems counts as unsaved, so one click on Save repairs it.
          const hasIssues = Array.isArray(api.issues) && api.issues.length > 0;
          setSaved(hasIssues ? null : snapshotOf({ name: api.name, slug: api.slug, uid: apiUid, selection: apiSelection }));
        }
        setStatus('ready');
      } catch (error) {
        setStatus(error?.response?.status === 404 ? 'not-found' : 'error');
      }
    })();
  }, [id, isNew]);

  const slugCheck = useSlugCheck(slug, isNew ? null : id);
  const preview = usePreview({ enabled: canPreview, name, uid, selection, schemas, refreshKey: previewKey });

  const current = snapshotOf({ name, slug, uid, selection });
  const isDirty = current !== saved;
  const nameError = name.trim().length < 2 ? 'Enter a name of at least 2 characters.' : null;
  const fieldsError = !uid ? 'Choose a content type.' : selection.size === 0 ? 'Select at least one field.' : null;
  const slugError = slugCheck.status === 'error' ? slugCheck.message : !slug ? 'Slug is required.' : null;

  const rootFields = useMemo(() => {
    const attributes = schemas?.[uid]?.attributes || {};
    return [...selection]
      .filter((path) => !path.includes('.') && attributes[path]?.kind === 'fields')
      .map((path) => ({ name: path, type: attributes[path].type }));
  }, [schemas, uid, selection]);

  const onNameChange = (event) => {
    const value = event.target.value;
    setName(value);
    if (!slugEdited) setSlug(slugify(value));
  };

  const onContentTypeChange = (value) => {
    setUid(value);
    setSelection(defaultSelection(schemas, value));
    setOpen(new Set());
    setSearch('');
  };

  const onToggleOpen = useCallback((path) => {
    setOpen((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const onSubmit = async (event) => {
    event?.preventDefault();
    setShowErrors(true);
    setServerErrors([]);
    if (slugCheck.status === 'checking') {
      toggleNotification({ type: 'info', message: 'Still checking the slug. Try again in a moment.' });
      return;
    }
    const problems = [
      nameError && `Name: ${nameError}`,
      slugError && `Slug: ${slugError}`,
      fieldsError,
    ].filter(Boolean);
    if (problems.length > 0) {
      toggleNotification({ type: 'warning', message: problems.join(' ') });
      return;
    }

    const body = {
      name: name.trim(),
      slug,
      selectedContentType: { uid, displayName: schemas[uid].displayName },
      structure: selectionToStructure(selection, schemas, uid),
    };
    setIsSaving(true);
    try {
      if (isNew) {
        const created = await customApiRequest.addCustomApi(body);
        toggleNotification({ type: 'success', message: `Created “${created.name}”. It is live at /custom-api/${created.slug}.` });
        setSaved(current);
        loadedFor.current = created.documentId;
        navigate(`../${created.documentId}`, { replace: true });
      } else {
        const updated = await customApiRequest.updateCustomApi(id, body);
        toggleNotification({ type: 'success', message: `Saved “${updated.name}”.` });
        setStoredIssues(updated.issues || []);
        setSaved(current);
        setShowErrors(false);
      }
    } catch (error) {
      const messages = getErrorMessages(error);
      setServerErrors(messages);
      toggleNotification({ type: 'danger', message: messages[0] });
    } finally {
      setIsSaving(false);
    }
  };

  if (status === 'loading' || isLoadingPermissions) return <Page.Loading />;
  if (status === 'not-found') {
    return (
      <Page.Main>
        <Layouts.Header
          title="Custom API not found"
          navigationAction={<BackLink />}
          subtitle="It may have been deleted."
        />
      </Page.Main>
    );
  }
  if (status === 'error') return <Page.Error />;

  const contentTypes = Object.values(schemas);
  // A saved API whose content type may not be exposed (for example admin users) cannot be fixed, only deleted.
  const unrepairable = !isNew && !uid;
  const readOnly = !canSave || unrepairable;
  const title = isNew ? 'Create a custom API' : name.trim() || 'Untitled custom API';

  return (
    <Page.Main>
      <Page.Title>{title}</Page.Title>
      <form onSubmit={onSubmit} noValidate>
        <Layouts.Header
          navigationAction={<BackLink />}
          title={title}
          subtitle={
            unrepairable
              ? 'This custom API is switched off.'
              : readOnly
              ? 'You can view this custom API. You do not have permission to change it.'
              : isNew
                ? 'Pick a content type and the fields to expose. You get a public, read-only endpoint.'
                : isDirty
                  ? 'You have unsaved changes.'
                  : 'All changes saved.'
          }
          primaryAction={
            readOnly ? null : (
              <Button type="submit" startIcon={<Check />} loading={isSaving} disabled={!isDirty || isSaving}>
                {isNew ? 'Create' : 'Save'}
              </Button>
            )
          }
        />
        <Layouts.Content>
          <Grid.Root gap={4}>
            <Grid.Item col={8} s={12} direction="column" alignItems="stretch">
              <Flex direction="column" alignItems="stretch" gap={4} width="100%">
                {(storedIssues.length > 0 || serverErrors.length > 0) && (
                  <Box background="danger100" hasRadius padding={4} borderColor="danger200" borderStyle="solid" borderWidth="1px">
                    <Typography fontWeight="semiBold" textColor="danger700" tag="p">
                      {serverErrors.length > 0 ? 'The server did not accept these settings:' : 'This custom API needs attention:'}
                    </Typography>
                    <ul style={{ margin: '8px 0 0 20px', listStyle: 'disc' }}>
                      {(serverErrors.length > 0 ? serverErrors : storedIssues).map((message) => (
                        <li key={message}>
                          <Typography variant="pi" textColor="danger700">
                            {message}
                          </Typography>
                        </li>
                      ))}
                    </ul>
                    {serverErrors.length === 0 && (
                      <Typography variant="pi" textColor="danger700" tag="p" style={{ marginTop: 8 }}>
                        {uid
                          ? 'The endpoint skips these parts. Save to remove them from the definition.'
                          : 'The endpoint is switched off. This custom API cannot be repaired: delete it from the list.'}
                      </Typography>
                    )}
                  </Box>
                )}

                <Box {...card}>
                  <Flex direction="column" alignItems="stretch" gap={5}>
                    <Typography variant="delta" tag="h2">
                      Details
                    </Typography>
                    <Grid.Root gap={5}>
                      <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                        <Field.Root name="name" required error={showErrors ? nameError : undefined} width="100%">
                          <Field.Label>Name</Field.Label>
                          <TextInput
                            value={name}
                            onChange={onNameChange}
                            placeholder="Book catalog"
                            disabled={readOnly}
                            autoFocus={isNew}
                          />
                          <Field.Hint>Shown only in the admin panel.</Field.Hint>
                          <Field.Error />
                        </Field.Root>
                      </Grid.Item>
                      <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                        <Field.Root
                          name="slug"
                          required
                          error={slugCheck.status === 'error' || (showErrors && slugError) ? slugError : undefined}
                          hint={
                            slugCheck.status === 'checking'
                              ? 'Checking…'
                              : slugCheck.status === 'ok'
                                ? `Available: /custom-api/${slug}`
                                : 'Part of the URL: /custom-api/<slug>'
                          }
                          width="100%"
                        >
                          <Field.Label>Slug</Field.Label>
                          <TextInput
                            value={slug}
                            onChange={(event) => {
                              setSlugEdited(true);
                              setSlug(event.target.value.toLowerCase());
                            }}
                            placeholder="book-catalog"
                            disabled={readOnly}
                          />
                          <Field.Hint />
                          <Field.Error />
                        </Field.Root>
                      </Grid.Item>
                      <Grid.Item col={12} direction="column" alignItems="stretch">
                        <Field.Root
                          name="contentType"
                          required
                          error={showErrors && !uid ? 'Choose a content type.' : undefined}
                          hint={
                            isNew
                              ? 'The collection type this API reads from. Only types made in your project are listed.'
                              : 'The content type cannot be changed. Create a new custom API to read another type.'
                          }
                          width="100%"
                        >
                          <Field.Label>Content type</Field.Label>
                          <SingleSelect
                            value={uid || undefined}
                            onChange={onContentTypeChange}
                            placeholder="Choose a collection type"
                            disabled={!isNew || readOnly}
                          >
                            {contentTypes.map((contentType) => (
                              <SingleSelectOption key={contentType.uid} value={contentType.uid}>
                                {contentType.displayName}
                              </SingleSelectOption>
                            ))}
                          </SingleSelect>
                          <Field.Hint />
                          <Field.Error />
                        </Field.Root>
                      </Grid.Item>
                    </Grid.Root>
                  </Flex>
                </Box>

                <Box {...card}>
                  <Flex direction="column" alignItems="stretch" gap={5}>
                    <Flex justifyContent="space-between" alignItems="flex-start" gap={4} wrap="wrap">
                      <Flex direction="column" alignItems="stretch" gap={1}>
                        <Typography variant="delta" tag="h2">
                          Fields
                        </Typography>
                        <Typography variant="pi" textColor={showErrors && fieldsError ? 'danger600' : 'neutral600'}>
                          {showErrors && fieldsError
                            ? fieldsError
                            : uid
                              ? `${selection.size} selected. Open a relation to add fields from the related content type.`
                              : 'Choose a content type to see its fields.'}
                        </Typography>
                      </Flex>
                      {uid && (
                        <Box style={{ minWidth: 240 }}>
                          <TextInput
                            aria-label="Search fields"
                            placeholder="Search fields"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            startAction={<Search />}
                          />
                        </Box>
                      )}
                    </Flex>
                    {uid && (
                      <FieldTree
                        schemas={schemas}
                        uid={uid}
                        selection={selection}
                        onChange={setSelection}
                        open={open}
                        onToggleOpen={onToggleOpen}
                        search={search.trim()}
                        disabled={readOnly}
                      />
                    )}
                  </Flex>
                </Box>
              </Flex>
            </Grid.Item>

            <Grid.Item col={4} s={12} direction="column" alignItems="stretch">
              <Flex direction="column" alignItems="stretch" gap={4} width="100%">
                <PreviewCard
                  state={preview}
                  canPreview={canPreview}
                  onRefresh={() => setPreviewKey((key) => key + 1)}
                />
                <EndpointCard
                  slug={slugFormatError(slug) ? null : slug}
                  isNew={isNew}
                  isLive={!isNew && !isDirty}
                  fields={rootFields}
                />
              </Flex>
            </Grid.Item>
          </Grid.Root>
        </Layouts.Content>
      </form>
    </Page.Main>
  );
};

const BackLink = () => (
  <Link tag={NavLink} to=".." relative="path" startIcon={<ArrowLeft />}>
    Back
  </Link>
);

export default EditPage;
