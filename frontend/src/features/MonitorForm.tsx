import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useI18n } from '../i18n'
import { api, json } from '../services/api'
import type { Monitor, MonitorInput } from '../types'
import { ErrorBox, Modal, useToast } from '../components/ui'

export function MonitorForm({ monitor, onClose }: { monitor?: Monitor; onClose: () => void }) {
  const { t } = useI18n(),
    toast = useToast(),
    client = useQueryClient()
  const schema = z.object({
    name: z.string().trim().min(1, t('required')).max(100),
    url: z
      .string()
      .url(t('invalidUrl'))
      .refine((value) => /^https?:\/\//.test(value), t('invalidUrl')),
    interval_seconds: z.number(),
    timeout_seconds: z.number().min(2, t('invalidNumber')).max(30, t('invalidNumber')),
    expected_status: z.number().int().min(100, t('invalidNumber')).max(599, t('invalidNumber')),
    notify: z.boolean(),
  })
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<MonitorInput>({
    resolver: zodResolver(schema),
    defaultValues: monitor ?? {
      name: '',
      url: '',
      interval_seconds: 300,
      timeout_seconds: 10,
      expected_status: 200,
      notify: true,
    },
  })
  const mutation = useMutation({
    mutationFn: (data: MonitorInput) =>
      api(`/monitors${monitor ? '/' + monitor.id : ''}`, json(monitor ? 'PUT' : 'POST', data)),
    onSuccess: () => {
      void client.invalidateQueries()
      toast(t(monitor ? 'saved' : 'createdToast'))
      onClose()
    },
  })
  return (
    <Modal title={t(monitor ? 'editMonitor' : 'addMonitor')} onClose={onClose}>
      <form onSubmit={handleSubmit((data) => mutation.mutate(data))} className="form">
        <label>
          {t('monitorName')}
          <input autoComplete="off" placeholder={t('exampleName')} {...register('name')} />
          {errors.name && <small className="field-error">{errors.name.message}</small>}
        </label>
        <label>
          {t('url')}
          <input placeholder="https://example.com" {...register('url')} />
          <small>{t('publicUrl')}</small>
          {errors.url && <small className="field-error">{errors.url.message}</small>}
        </label>
        <label>
          {t('interval')}
          <select {...register('interval_seconds', { valueAsNumber: true })}>
            {[60, 300, 600, 900, 1800, 3600].map((value) => (
              <option key={value} value={value}>
                {value / 60} {t('minute')}
              </option>
            ))}
          </select>
        </label>
        <div className="form-row">
          <label>
            {t('timeout')}
            <input
              type="number"
              min="2"
              max="30"
              {...register('timeout_seconds', { valueAsNumber: true })}
            />
            {errors.timeout_seconds && (
              <small className="field-error">{errors.timeout_seconds.message}</small>
            )}
          </label>
          <label>
            {t('expectedStatus')}
            <input
              type="number"
              min="100"
              max="599"
              {...register('expected_status', { valueAsNumber: true })}
            />
            {errors.expected_status && (
              <small className="field-error">{errors.expected_status.message}</small>
            )}
          </label>
        </div>
        <label className="checkbox">
          <input type="checkbox" {...register('notify')} />
          {t('enableNotifications')}
        </label>
        {mutation.error && <ErrorBox error={mutation.error} />}
        <div className="modal-footer">
          <button type="button" className="button" onClick={onClose}>
            {t('cancel')}
          </button>
          <button className="button primary" disabled={mutation.isPending}>
            {t(mutation.isPending ? 'loading' : monitor ? 'saveChanges' : 'createMonitor')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
