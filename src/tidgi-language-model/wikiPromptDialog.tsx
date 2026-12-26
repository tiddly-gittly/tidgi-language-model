import { PromptConfigForm, PromptExecutionInspector, PromptTreeEditor } from '@memeloop/react-ui/agent/prompts';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { deepEquals, type RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import type { PersonaContributions } from 'memeloop';
import React, { useEffect, useState } from 'react';
import type { wikiPromptLabels } from './wikiPromptLabels';
import { createWikiPromptController, readWikiPrompt, saveWikiPrompt, visibleContributions, wikiPromptPorts, type WikiPromptSnapshot } from './wikiPromptPorts';

interface WikiPromptDialogProps {
  conversationId: string;
  definitionId: string;
  draft: string;
  initialMode: 'edit' | 'preview';
  copy: ReturnType<typeof wikiPromptLabels>;
  refresh: () => void;
  onClose: () => void;
}

interface Editor {
  original: WikiPromptSnapshot;
  value?: PersonaContributions;
  schema: RJSFSchema;
  signal: AbortSignal;
}

function settingSchema(value: string | boolean | number): RJSFSchema {
  return { type: typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : 'string' };
}

export function WikiPromptDialog({ conversationId, definitionId, draft, initialMode, copy, refresh, onClose }: WikiPromptDialogProps) {
  const [ports] = useState(wikiPromptPorts);
  const [controller] = useState(() => ports && createWikiPromptController(ports.instance));
  const [preview, setPreview] = useState(controller?.getState());
  const [mode, setMode] = useState(initialMode);
  const [attempt, setAttempt] = useState(0);
  const [editor, setEditor] = useState<Editor>();
  const [selectedPath, setSelectedPath] = useState<string[]>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<'invalid' | 'conflict' | 'failed'>();
  const { labels } = copy;

  useEffect(() => {
    if (!ports || !controller) return;
    const abort = new AbortController();
    const { signal } = abort;
    const unsubscribe = controller.subscribe(setPreview);
    controller.open(mode);
    setError(undefined);
    setEditor(undefined);
    const load = async () => {
      const original = await readWikiPrompt(ports, conversationId, definitionId, signal);
      signal.throwIfAborted();
      if (mode === 'preview') {
        await controller.generate(visibleContributions(original), conversationId, draft);
      } else {
        const schema: RJSFSchema = await ports.instance.getPersonaContributionsSchema();
        signal.throwIfAborted();
        if (!Object.keys(schema.properties ?? {}).length) throw new Error('wiki_prompt_schema_missing');
        setEditor({ original, value: original.overrides, schema, signal });
      }
    };
    void load().catch(() => {
      if (!signal.aborted) setError('failed');
    });
    return () => {
      abort.abort();
      unsubscribe();
      controller.close();
    };
  }, [attempt, controller, conversationId, definitionId, draft, mode, ports]);

  async function save(showPreview: boolean) {
    if (!ports || !editor || saving) return;
    const { original, value, schema, signal } = editor;
    setSaving(true);
    setError(undefined);
    try {
      if (value && validator.validateFormData(value, schema).errors.length) {
        setError('invalid');
        return;
      }
      // Desktop prepares the actual request from saved conversation data only.
      if (value && !deepEquals(original.overrides, value)) {
        await saveWikiPrompt(ports, conversationId, definitionId, original, value, signal);
        refresh();
      }
      if (showPreview) setMode('preview');
      else onClose();
    } catch (cause) {
      if (!signal.aborted) {
        setError(cause instanceof Error && ['wiki_prompt_config_changed', 'wiki_prompt_binding_changed'].includes(cause.message) ? 'conflict' : 'failed');
      }
    } finally {
      if (!signal.aborted) setSaving(false);
    }
  }

  const failed = !ports || error === 'failed' || preview?.currentStep === 'error';
  const audit = !preview?.loading && preview?.result?.audit;
  const visible = editor && visibleContributions({ ...editor.original, overrides: editor.value });
  const treeProps = {
    disabled: saving,
    formFieldsToScrollTo: selectedPath,
    onFieldReveal: () => {
      setSelectedPath(undefined);
    },
  };
  return (
    <Dialog open fullWidth maxWidth='lg' className='memeloop-tw-prompt' onClose={saving ? undefined : onClose}>
      <DialogTitle>{mode === 'edit' ? copy.edit : copy.preview}</DialogTitle>
      <DialogContent dividers sx={{ height: '70vh' }}>
        {(failed || error) && <Alert severity='error'>{error && error !== 'failed' ? copy[error] : labels.operationError}</Alert>}
        {mode === 'edit' && editor
          ? (
            <>
              <PromptTreeEditor
                {...treeProps}
                contributions={visible}
                labels={copy.editor.tree}
                onChange={({ prompts }) => {
                  if (prompts) setEditor({ ...editor, value: { ...editor.value, prompts } });
                }}
              />
              {Object.keys(visible?.promptTrees ?? {}).map(slot => (
                <div key={slot} data-prompt-slot={slot}>
                  <PromptTreeEditor
                    {...treeProps}
                    slot={slot}
                    labels={{ ...copy.editor.tree, prompts: slot }}
                    contributions={visible}
                    onChange={({ promptTrees }) => {
                      const next = promptTrees?.[slot];
                      if (next) setEditor({ ...editor, value: { ...editor.value, promptTrees: { ...editor.value?.promptTrees, [slot]: next } } });
                    }}
                  />
                </div>
              ))}
              {visible?.settings && Object.keys(visible.settings).length > 0 && (
                <PromptConfigForm
                  schema={{
                    type: 'object',
                    properties: {
                      settings: {
                        type: 'object',
                        title: copy.sections,
                        properties: Object.fromEntries(Object.entries(visible.settings).map(([id, value]) => [id, settingSchema(value)])),
                      },
                    },
                  }}
                  formData={{ settings: visible.settings }}
                  onChange={({ settings }) => {
                    const next = new Map(Object.entries(editor.value?.settings ?? {}));
                    for (const [id, previous] of Object.entries(visible.settings ?? {})) {
                      const value = settings?.[id];
                      if (value === previous) continue;
                      if (value === undefined) next.delete(id);
                      else next.set(id, value);
                    }
                    setEditor({ ...editor, value: { ...editor.value, settings: Object.fromEntries(next) } });
                  }}
                  disabled={saving}
                  promptEditorLabels={copy.editor}
                  validationErrorMessage={copy.invalid}
                />
              )}
            </>
          )
          : mode === 'preview' && audit && controller
          ? (
            <PromptExecutionInspector
              audit={audit}
              controller={controller}
              labels={copy.inspector}
              view={preview.activeTab}
              onViewChange={view => { controller.setActiveTab(view); }}
              onFieldSelect={paths => {
                setSelectedPath(paths);
                setMode('edit');
              }}
            />
          )
          : !failed && labels.loading}
      </DialogContent>
      <DialogActions disableSpacing>
        <Button disabled={saving} onClick={onClose}>{mode === 'edit' ? copy.cancel : copy.close}</Button>
        {failed && ports && !editor && <Button onClick={() => { setAttempt(value => value + 1); }}>{labels.retry}</Button>}
        {mode === 'preview' && <Button onClick={() => { setMode('edit'); }}>{copy.edit}</Button>}
        {mode === 'edit' && editor && (
          <>
            <Button disabled={saving} onClick={() => { void save(true); }}>{copy.savePreview}</Button>
            <Button disabled={saving} variant='contained' onClick={() => { void save(false); }}>{copy.save}</Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}
