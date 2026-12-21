import { sameDance } from '../../eventForm';
import type { TabProps } from '../../hooks/useEventEditor';
import type { Dance, EventDetail } from '../../types';
import {
  LABEL_CLASS,
  SECONDARY_BUTTON,
  carouselText,
  controlClass,
  describedBy,
  formatDatePt,
  notVisibleReason,
} from '../../utils';
import { Field, FieldError, ResetButton } from '../Field';

interface OptionProps {
  id: 'featured' | 'hidden';
  label: string;
  hint: string;
  checked: boolean;
  error?: string;
  onChange: (checked: boolean) => void;
}

function Option({ id, label, hint, checked, error, onChange }: OptionProps) {
  return (
    <div className="rounded-lg border border-slate-200">
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3 p-3">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(`${id}-hint`, error && `${id}-error`)}
          className="mt-0.5 h-5 w-5 shrink-0"
        />
        <span>
          <span className="block text-sm font-semibold text-slate-800">{label}</span>
          <span id={`${id}-hint`} className="block text-sm text-slate-600">
            {hint}
          </span>
        </span>
      </label>
      <div className="px-3">
        <FieldError id={`${id}-error`} message={error} />
      </div>
    </div>
  );
}

/** O que o destaque manual faz por este evento, sem prometer o que o site não faz. */
function featuredHint(event: EventDetail): string {
  const reason = notVisibleReason(event);
  if (reason) return `Sem efeito agora: o evento não aparece no site porque ${reason}.`;
  const base = event.sponsorship
    ? 'O patrocínio já dá prioridade ao evento no carrossel do fim de semana.'
    : 'Dá prioridade ao evento no carrossel do fim de semana.';
  return `${base} ${carouselText(event.visibility)}.`;
}

/** Tudo do evento em uma tela só; o patrocínio fica na outra aba. */
export function EventTab({ editor, detail, taxonomy, form }: TabProps) {
  const { errors, preview, updateField } = editor;
  const { original } = detail;
  const suggestion = preview?.suggestedDate ?? null;
  const dance = form.dance ?? original.dance;
  const isDance = (form.categoryOverride || original.category) === 'DANCA';

  function updateDance(next: Dance) {
    updateField('dance', sameDance(next, original.dance) ? null : next);
  }

  return (
    <div className="space-y-5">
      <Field
        id="title"
        label="Título"
        error={errors.title}
        original={{
          changed: form.title.trim() !== original.title.trim(),
          text: original.title,
          onReset: () => updateField('title', original.title),
        }}
      >
        {(control) => (
          <input
            {...control}
            type="text"
            value={form.title}
            onChange={(event) => updateField('title', event.target.value)}
          />
        )}
      </Field>

      <div>
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <Field
            id="date"
            label="Data"
            error={errors.date}
            original={{
              changed: form.date !== original.date,
              text: formatDatePt(original.date),
              onReset: () => updateField('date', original.date),
            }}
          >
            {(control) => (
              <input
                {...control}
                type="date"
                value={form.date}
                onChange={(event) => updateField('date', event.target.value)}
              />
            )}
          </Field>

          <Field
            id="time"
            label="Horário (opcional)"
            error={errors.time}
            original={{
              changed: (form.time || null) !== original.time,
              text: original.time ?? 'sem horário',
              onReset: () => updateField('time', original.time ?? ''),
            }}
          >
            {(control) => (
              <input
                {...control}
                type="time"
                value={form.time}
                onChange={(event) => updateField('time', event.target.value)}
              />
            )}
          </Field>
        </div>

        {suggestion && form.date !== suggestion ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <p className="min-w-0 flex-1 basis-56">
              A data é bem anterior ao post do Instagram. O ano pode ter vindo errado da coleta.
            </p>
            <button
              type="button"
              onClick={() => {
                updateField('date', suggestion);
                document.getElementById('date')?.focus();
              }}
              className={SECONDARY_BUTTON}
            >
              Usar {formatDatePt(suggestion)}
            </button>
          </div>
        ) : null}
      </div>

      <div className="grid gap-5">
        <Field
          id="location"
          label="Local"
          error={errors.location}
          original={{
            changed: form.location.trim() !== original.location.trim(),
            text: original.location,
            onReset: () => updateField('location', original.location),
          }}
        >
          {(control) => (
            <input
              {...control}
              type="text"
              value={form.location}
              onChange={(event) => updateField('location', event.target.value)}
            />
          )}
        </Field>

        <Field
          id="address"
          label="Endereço"
          error={errors.address}
          original={{
            changed: form.address.trim() !== original.address.trim(),
            text: original.address,
            onReset: () => updateField('address', original.address),
          }}
        >
          {(control) => (
            <input
              {...control}
              type="text"
              value={form.address}
              onChange={(event) => updateField('address', event.target.value)}
            />
          )}
        </Field>
      </div>

      <div className="grid items-start gap-5 sm:grid-cols-2">
        <Field id="category" label="Categoria" error={errors.category}>
          {(control) => (
            <select
              {...control}
              value={form.categoryOverride}
              onChange={(event) => updateField('categoryOverride', event.target.value)}
            >
              <option value="">{original.categoryLabel} (original)</option>
              {taxonomy.categories
                .filter(
                  (option) =>
                    option.value !== original.category || form.categoryOverride === option.value,
                )
                .map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
            </select>
          )}
        </Field>

        <Field
          id="ticketUrl"
          label="Link do ingresso (opcional)"
          error={errors.ticketUrl}
          original={{
            changed: (form.ticketUrl.trim() || null) !== original.ticketUrl,
            text: original.ticketUrl ?? 'sem link',
            onReset: () => updateField('ticketUrl', original.ticketUrl ?? ''),
          }}
        >
          {(control) => (
            <input
              {...control}
              type="url"
              inputMode="url"
              placeholder="https://..."
              value={form.ticketUrl}
              onChange={(event) => updateField('ticketUrl', event.target.value)}
            />
          )}
        </Field>
      </div>

      {isDance ? (
        <div>
          <fieldset
            id="dance"
            tabIndex={-1}
            aria-describedby={describedBy(errors.dance && 'dance-error')}
          >
            <legend className={LABEL_CLASS}>Estilos de dança</legend>
            <div className="mt-1 grid gap-x-4 min-[360px]:grid-cols-2 sm:grid-cols-3">
              {taxonomy.danceStyles.map((style) => (
                <label
                  key={style.value}
                  className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={dance.styles.includes(style.value)}
                    onChange={(event) =>
                      updateDance({
                        ...dance,
                        styles: event.target.checked
                          ? [...dance.styles, style.value]
                          : dance.styles.filter((value) => value !== style.value),
                      })
                    }
                    className="h-5 w-5 shrink-0"
                  />
                  {style.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label htmlFor="danceFormat" className={`${LABEL_CLASS} mt-3`}>
            Formato
          </label>
          <select
            id="danceFormat"
            value={dance.format ?? ''}
            onChange={(event) => updateDance({ ...dance, format: event.target.value || null })}
            className={`${controlClass(Boolean(errors.dance))} mt-1`}
          >
            <option value="">Sem formato definido</option>
            {taxonomy.danceFormats.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <FieldError id="dance-error" message={errors.dance} />
          {form.dance ? (
            <ResetButton
              label="estilo de dança"
              onClick={() => {
                updateField('dance', null);
                document.getElementById('danceFormat')?.focus();
              }}
            />
          ) : null}
        </div>
      ) : null}

      <Field
        id="description"
        label="Descrição"
        error={errors.description}
        original={{
          changed: form.description.trim() !== original.description.trim(),
          onReset: () => updateField('description', original.description),
        }}
      >
        {(control) => (
          <textarea
            {...control}
            rows={8}
            value={form.description}
            onChange={(event) => updateField('description', event.target.value)}
          />
        )}
      </Field>

      <Field
        id="note"
        label="Curadoria Agenda Maceió (opcional)"
        error={errors.note}
        hint="Pública: aparece na página do evento e na descrição para buscadores."
        original={{
          changed: form.note.trim() !== original.note.trim(),
          text: original.note,
          onReset: () => updateField('note', original.note),
        }}
      >
        {(control) => (
          <textarea
            {...control}
            rows={3}
            value={form.note}
            onChange={(event) => updateField('note', event.target.value)}
          />
        )}
      </Field>

      <section aria-labelledby="display-title" className="space-y-3">
        <h3 id="display-title" className={LABEL_CLASS}>
          Exibição no site
        </h3>
        <Option
          id="featured"
          label="Destacar na página inicial"
          hint={featuredHint(preview ?? detail)}
          checked={form.featured}
          error={errors.featured}
          onChange={(checked) => updateField('featured', checked)}
        />
        <Option
          id="hidden"
          label="Ocultar do site"
          hint={
            preview?.campaigns.some((campaign) => campaign.status !== 'ended')
              ? 'Este evento está em campanha. Retire-o dela na aba Patrocínio para poder ocultar.'
              : 'O evento sai da agenda e a página dele deixa de ser gerada.'
          }
          checked={form.hidden}
          error={errors.hidden}
          onChange={(checked) => updateField('hidden', checked)}
        />
      </section>
    </div>
  );
}
