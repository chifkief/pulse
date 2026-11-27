import { useState } from 'react'
import { MoreHorizontal, Pause, Pencil, Play, RefreshCw, Trash2 } from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api, json } from '../services/api'
import { useI18n } from '../i18n'
import type { Monitor } from '../types'
import { ErrorBox, Modal, useToast } from '../components/ui'
import { MonitorForm } from './MonitorForm'

export function MonitorActions({
  monitor,
  expanded = false,
}: {
  monitor: Monitor
  expanded?: boolean
}) {
  const [edit, setEdit] = useState(false),
    [remove, setRemove] = useState(false)
  const client = useQueryClient(),
    toast = useToast(),
    navigate = useNavigate(),
    { t } = useI18n()
  const mutation = useMutation({
    mutationFn: (action: string) =>
      api(
        `/monitors/${monitor.id}${action === 'delete' ? '' : '/' + action}`,
        json(
          action === 'delete' ? 'DELETE' : action === 'pause' ? 'PATCH' : 'POST',
          action === 'pause' ? { paused: !monitor.paused } : undefined,
        ),
      ),
    onSuccess: (_, action) => {
      void client.invalidateQueries()
      toast(
        t(
          action === 'delete'
            ? 'deleted'
            : action === 'check'
              ? 'queued'
              : monitor.paused
                ? 'resumedToast'
                : 'pausedToast',
        ),
      )
      if (action === 'delete') {
        setRemove(false)
        navigate('/app/monitors')
      }
    },
  })
  const controls = (
    <>
      <button
        onClick={() => mutation.mutate('check')}
        disabled={mutation.isPending || monitor.paused}
      >
        <RefreshCw size={15} />
        {t('checkNow')}
      </button>
      <button onClick={() => mutation.mutate('pause')} disabled={mutation.isPending}>
        {monitor.paused ? <Play size={15} /> : <Pause size={15} />}{' '}
        {t(monitor.paused ? 'resume' : 'pause')}
      </button>
      <button onClick={() => setEdit(true)}>
        <Pencil size={15} />
        {t('edit')}
      </button>
      <button className="danger-text" onClick={() => setRemove(true)}>
        <Trash2 size={15} />
        {t('delete')}
      </button>
    </>
  )
  return (
    <>
      <div className={expanded ? 'expanded-actions' : 'actions-wrapper'}>
        {expanded ? (
          controls
        ) : (
          <details className="action-menu">
            <summary aria-label={t('actions')}>
              <MoreHorizontal size={20} />
            </summary>
            <div className="action-popover">{controls}</div>
          </details>
        )}
      </div>
      {mutation.error && !remove && (
        <Modal title={t('error')} onClose={() => mutation.reset()}>
          <ErrorBox error={mutation.error} />
        </Modal>
      )}
      {edit && <MonitorForm monitor={monitor} onClose={() => setEdit(false)} />}
      {remove && (
        <Modal title={t('deleteTitle')} onClose={() => setRemove(false)}>
          <p className="muted">{t('deleteHint')}</p>
          <p>
            <strong>{monitor.name}</strong>
          </p>
          {mutation.error && <ErrorBox error={mutation.error} />}
          <div className="modal-footer">
            <button className="button" onClick={() => setRemove(false)}>
              {t('cancel')}
            </button>
            <button
              className="button danger"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate('delete')}
            >
              {t('delete')}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
