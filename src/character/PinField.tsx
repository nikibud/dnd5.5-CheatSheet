// PIN boxes (#7): a 4-digit field that opens the phone's number pad, and the "choose a PIN +
// type it again" pair used when creating a character, adding a PIN later and in DM settings.
import type { Ref } from 'preact';
import { useId, useState } from 'preact/hooks';
import { cleanPinInput, isValidPin, PIN_LENGTH } from './pin.ts';

export interface PinFieldProps {
  label: string;
  value: string;
  onChange: (pin: string) => void;
  /** Called once the fourth digit is typed (used to unlock without an extra tap). */
  onComplete?: (pin: string) => void;
  hint?: string;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Show the digits instead of dots. */
  visible?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}

export function PinField(props: PinFieldProps) {
  const hintId = useId();
  return (
    <div class="field pin-field">
      <label>
        <span>{props.label}</span>
        <input
        ref={props.inputRef}
        class={props.visible ? 'pin-input' : 'pin-input is-masked'}
        // type="text" + inputmode="numeric": the phone shows its number pad, and no password
        // manager offers to save the PIN. Digits are hidden with CSS (see .is-masked).
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        autoCorrect="off"
        spellcheck={false}
        maxLength={PIN_LENGTH}
        value={props.value}
        disabled={props.disabled}
        autoFocus={props.autoFocus}
        aria-invalid={props.invalid || undefined}
        aria-describedby={props.hint ? hintId : undefined}
        onInput={(e) => {
          const pin = cleanPinInput(e.currentTarget.value);
          e.currentTarget.value = pin;
          props.onChange(pin);
          if (pin.length === PIN_LENGTH) props.onComplete?.(pin);
        }}
      />
      </label>
      {props.hint && (
        <small id={hintId} class="muted">
          {props.hint}
        </small>
      )}
    </div>
  );
}

export interface NewPin {
  pin: string;
  confirm: string;
}

export const emptyNewPin = (): NewPin => ({ pin: '', confirm: '' });

/** What is wrong with a new PIN pair (plain English), empty when it can be saved. */
export function newPinProblems({ pin, confirm }: NewPin): string[] {
  if (!isValidPin(pin)) return [`Choose a PIN of exactly ${PIN_LENGTH} digits.`];
  if (confirm !== pin) return ['The two PINs don’t match. Type the same 4 digits again.'];
  return [];
}

export function NewPinFields(props: {
  value: NewPin;
  onChange: (v: NewPin) => void;
  label?: string;
  confirmLabel?: string;
  autoFocus?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const { value, onChange } = props;
  return (
    <div class="pin-pair">
      <PinField
        label={props.label ?? 'Choose a 4-digit PIN'}
        value={value.pin}
        visible={visible}
        autoFocus={props.autoFocus}
        onChange={(pin) => onChange({ ...value, pin })}
      />
      <PinField
        label={props.confirmLabel ?? 'Type the PIN again'}
        value={value.confirm}
        visible={visible}
        invalid={value.confirm.length === PIN_LENGTH && value.confirm !== value.pin}
        onChange={(confirm) => onChange({ ...value, confirm })}
      />
      <label class="switch">
        <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.currentTarget.checked)} />
        <span>Show digits</span>
      </label>
    </div>
  );
}
