import { PromptConfigForm, PromptExecutionInspector } from '@memeloop/react-ui/agent/prompts';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import type { AgentFrameworkConfig } from 'memeloop';
import React, { useEffect, useState } from 'react';
import type { wikiPromptLabels } from './wikiPromptLabels';
import { createWikiPromptController, readWikiPrompt, saveWikiPrompt, wikiPromptPorts } from './wikiPromptPorts';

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
  original: AgentFrameworkConfig;
  value: AgentFrameworkConfig;
  schema: RJSFSchema;
  signal: AbortSignal;
}

export function WikiPromptDialog({ conversationId, definitionId, draft, initialMode, copy, refresh, onClose }: WikiPromptDialogProps) {
  const [ports] = useState(wikiPromptPorts);
  const [controller] = useState(() => ports && createWikiPromptController(ports.instance));
  const [preview, setPreview] = useState(controller?.getState());
  const [mode, setMode] = useState(initialMode);
  const [attempt, setAttempt] = useState(0);
  const [editor, setEditor] = useState<Editor>();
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
      const { config, framework } = await readWikiPrompt(ports, conversationId, definitionId, signal);
      signal.throwIfAborted();
      if (mode === 'preview') {
        await controller.generate(config, conversationId, draft);
      } else {
        const schema: RJSFSchema = await ports.instance.getFrameworkConfigSchema(framework);
        signal.throwIfAborted();
        if (!Object.keys(schema.properties ?? {}).length) throw new Error('wiki_prompt_schema_missing');
        setEditor({ original: config, value: config, schema, signal });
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
      if (validator.validateFormData(value, schema).errors.length) {
        setError('invalid');
        return;
      }
      // Desktop prepares the actual request from saved conversation data only.
      if (JSON.stringify(original) !== JSON.stringify(value)) {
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
  return (
    <Dialog open fullWidth maxWidth='lg' className='memeloop-tw-prompt' onClose={saving ? undefined : onClose}>
      <DialogTitle>{mode === 'edit' ? copy.edit : copy.preview}</DialogTitle>
      <DialogContent dividers sx={{ height: '70vh' }}>
        {(failed || error) && <Alert severity='error'>{error && error !== 'failed' ? copy[error] : labels.operationError}</Alert>}
        {mode === 'edit' && editor
          ? (
            <PromptConfigForm
              schema={editor.schema}
              formData={editor.value}
              onChange={value => { setEditor({ ...editor, value }); }}
              disabled={saving}
              promptEditorLabels={copy.editor}
              validationErrorMessage={copy.invalid}
              formFieldsToScrollTo={preview?.formFieldsToScrollTo}
              onFieldReveal={() => { controller?.setFormFieldsToScrollTo([]); }}
            />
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
                controller.setFormFieldsToScrollTo(paths);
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
