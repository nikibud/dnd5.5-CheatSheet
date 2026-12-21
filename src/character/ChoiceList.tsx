// Big, thumb-friendly radio and checkbox lists built on native inputs (screen readers and
// keyboards work out of the box). The whole row is the label, so a tap anywhere picks it.
import { Fragment, type ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';

export interface ChoiceItem {
  value: string;
  label: string;
  hint?: ComponentChildren;
  /** Small tag after the label: "2014 rules", "2022" or "Playtest" (see sourceTag in cardFormat.ts). */
  tag?: string;
  /** Why it can't be picked (shown, and the input is disabled). */
  disabledReason?: string;
  /** Sub-heading shown above the first item of each group (e.g. "Level 1"). */
  group?: string;
}

export function RadioList(props: {
  legend: string;
  items: ChoiceItem[];
  value: string | undefined;
  onChange: (value: string) => void;
  hideLegend?: boolean;
}) {
  const name = useId();
  return (
    <fieldset class="choices">
      <legend class={props.hideLegend ? 'visually-hidden' : undefined}>{props.legend}</legend>
      {props.items.map((item) => (
        <Row key={item.value} item={item} type="radio" name={name} checked={props.value === item.value} onChange={() => props.onChange(item.value)} />
      ))}
    </fieldset>
  );
}

export function CheckList(props: {
  legend: string;
  items: ChoiceItem[];
  values: string[];
  max: number;
  onChange: (values: string[]) => void;
  /** e.g. "cantrips": used in "2 of 3 cantrips picked". */
  noun: string;
}) {
  const name = useId();
  const full = props.values.length >= props.max;
  const statusId = `${name}-status`;
  return (
    <fieldset class="choices" aria-describedby={statusId}>
      <legend>{props.legend}</legend>
      <p id={statusId} class={`pick-count${full ? ' is-full' : ''}`} aria-live="polite">
        {props.values.length} of {props.max} {props.noun} picked
        {full && props.max > 0 && <span class="pick-full"> · Limit reached: untick one to swap.</span>}
      </p>
      {props.items.length === 0 && <p class="empty">Nothing matches.</p>}
      {props.items.map((item, i) => {
        const heading = item.group && item.group !== props.items[i - 1]?.group ? <p class="choice-group">{item.group}</p> : null;
        const checked = props.values.includes(item.value);
        const disabledReason = item.disabledReason ?? (!checked && full ? 'limit' : undefined);
        return (
          <Fragment key={item.value}>
            {heading}
            <Row
              item={item}
              type="checkbox"
              name={name}
              checked={checked}
              disabled={!checked && !!disabledReason}
              onChange={() =>
                props.onChange(checked ? props.values.filter((v) => v !== item.value) : [...props.values, item.value])
              }
            />
          </Fragment>
        );
      })}
    </fieldset>
  );
}

function Row(props: {
  item: ChoiceItem;
  type: 'radio' | 'checkbox';
  name: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  const { item } = props;
  const disabled = props.disabled ?? !!item.disabledReason;
  const id = useId();
  // Name = the label (and tag); the hint and reason are read as the description.
  const described = [item.hint && `${id}-hint`, item.disabledReason && `${id}-why`].filter(Boolean).join(' ');
  return (
    <label class={`choice${props.checked ? ' is-checked' : ''}${disabled ? ' is-disabled' : ''}`}>
      <input
        type={props.type}
        name={props.name}
        value={item.value}
        checked={props.checked}
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        aria-describedby={described || undefined}
        onChange={props.onChange}
      />
      <span class="choice-text">
        <span class="choice-label" id={`${id}-label`}>
          {item.label}
          {item.tag && <span class={`choice-tag choice-tag--${item.tag.split(' ')[0].toLowerCase()}`}> {item.tag}</span>}
        </span>
        {item.hint && <span class="choice-hint" id={`${id}-hint`}>{item.hint}</span>}
        {item.disabledReason && <span class="choice-why" id={`${id}-why`}>{item.disabledReason}</span>}
      </span>
    </label>
  );
}
