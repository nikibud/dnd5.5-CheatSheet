// The Inventory tab of the character page (#11): a simple list of items with name, quantity,
// notes and an Equipped toggle. Add, edit and delete (with a confirm step), and big −/+ buttons
// for the quantity. Every change is saved at once (updateInventory in store.ts); the list itself
// lives in the character page so the tab count and Export always see the latest one.
//
// Choices:
// - Items keep the order they were added in; nothing jumps when you tap Equipped. Equipped
//   items get a gold badge and border instead.
// - Quantity 0 keeps the item (a used-up potion you may buy again), shown greyed. Delete removes it.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { InventoryItem } from './schema.ts';
import { updateInventory } from './store.ts';
import {
  EMPTY_DRAFT,
  MAX_ITEM_NAME,
  MAX_ITEM_NOTES,
  MAX_QUANTITY,
  addItem,
  changeQuantity,
  draftOf,
  draftProblems,
  inventorySummary,
  itemFromDraft,
  removeItem,
  replaceItem,
  toggleEquipped,
  type ItemDraft,
} from './inventory.ts';
import './Inventory.css';

type Mode = { kind: 'list' } | { kind: 'add' } | { kind: 'edit'; id: string } | { kind: 'delete'; id: string };

export function Inventory(props: {
  characterId: string;
  items: InventoryItem[];
  onChange: (items: InventoryItem[]) => void;
  /** Tests pass a fixed id maker. */
  newId?: () => string;
}) {
  const { items } = props;
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const [error, setError] = useState<string | null>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  const focusAfter = useRef<string | null>(null);

  // After closing a form or deleting, put focus somewhere sensible (not lost on <body>).
  useEffect(() => {
    const target = focusAfter.current;
    if (!target) return;
    focusAfter.current = null;
    const el = target === 'add' ? addBtn.current : document.getElementById(`inv-edit-${target}`);
    el?.focus();
  });

  const save = (next: InventoryItem[]) => {
    props.onChange(next);
    setError(null);
    updateInventory(props.characterId, next).catch((err: unknown) =>
      setError(`Could not save the inventory: ${err instanceof Error ? err.message : String(err)}`),
    );
  };

  const close = (focus: string) => {
    focusAfter.current = focus;
    setMode({ kind: 'list' });
  };

  return (
    <div class="inventory">
      <div class="inv-top">
        <p class="inv-summary muted">{items.length ? inventorySummary(items) : ''}</p>
        {mode.kind !== 'add' && (
          <button ref={addBtn} type="button" class="btn btn-primary inv-add" onClick={() => setMode({ kind: 'add' })}>
            <span aria-hidden="true">＋ </span>Add item
          </button>
        )}
      </div>

      {error && (
        <p class="danger-box" role="alert">
          {error}
        </p>
      )}

      {mode.kind === 'add' && (
        <ItemForm
          title="New item"
          initial={EMPTY_DRAFT}
          submitLabel="Add item"
          onCancel={() => close('add')}
          onSubmit={(d) => {
            save(addItem(items, itemFromDraft(d, (props.newId ?? (() => crypto.randomUUID()))())));
            close('add');
          }}
        />
      )}

      {items.length === 0 && mode.kind !== 'add' ? (
        <div class="panel empty-tab inv-empty">
          <p>
            <strong>No items yet</strong>
          </p>
          <p class="note">Tap “Add item” for weapons, armor, potions, coins or anything else you carry.</p>
        </div>
      ) : (
        <ul class="inv-list" aria-label="Items">
          {items.map((it) =>
            mode.kind === 'edit' && mode.id === it.id ? (
              <li key={it.id} class="inv-li">
                <ItemForm
                  title={`Edit ${it.name}`}
                  initial={draftOf(it)}
                  submitLabel="Save"
                  onCancel={() => close(it.id)}
                  onSubmit={(d) => {
                    save(replaceItem(items, itemFromDraft(d, it.id)));
                    close(it.id);
                  }}
                />
              </li>
            ) : (
              <li key={it.id} class="inv-li">
                <ItemRow
                  item={it}
                  confirming={mode.kind === 'delete' && mode.id === it.id}
                  onQuantity={(delta) => save(changeQuantity(items, it.id, delta))}
                  onEquip={() => save(toggleEquipped(items, it.id))}
                  onEdit={() => setMode({ kind: 'edit', id: it.id })}
                  onDelete={() => setMode({ kind: 'delete', id: it.id })}
                  onConfirmDelete={() => {
                    save(removeItem(items, it.id));
                    close('add');
                  }}
                  onCancelDelete={() => close(it.id)}
                />
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

function ItemRow(props: {
  item: InventoryItem;
  confirming: boolean;
  onQuantity: (delta: number) => void;
  onEquip: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}) {
  const { item } = props;
  const keepBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (props.confirming) keepBtn.current?.focus();
  }, [props.confirming]);
  const headingId = `inv-name-${item.id}`;
  const classes = ['inv-item', 'panel', item.equipped && 'is-equipped', item.quantity === 0 && 'is-empty'].filter(Boolean).join(' ');

  return (
    <article class={classes} aria-labelledby={headingId}>
      <div class="inv-head">
        <h3 id={headingId} class="inv-name">
          {item.name}
        </h3>
        {item.equipped && <span class="inv-badge">Equipped</span>}
      </div>
      {item.notes && <p class="inv-notes">{item.notes}</p>}

      <div class="inv-controls">
        <div class="inv-qty" role="group" aria-label={`Quantity of ${item.name}`}>
          <button
            type="button"
            class="inv-qty-btn"
            aria-label={`One less ${item.name}`}
            disabled={item.quantity <= 0}
            onClick={() => props.onQuantity(-1)}
          >
            −
          </button>
          <span class="inv-qty-value" aria-live="polite">
            <span class="visually-hidden">Quantity </span>
            {item.quantity}
          </span>
          <button
            type="button"
            class="inv-qty-btn"
            aria-label={`One more ${item.name}`}
            disabled={item.quantity >= MAX_QUANTITY}
            onClick={() => props.onQuantity(1)}
          >
            +
          </button>
        </div>
        <button type="button" class="inv-equip" aria-pressed={item.equipped} aria-label={`Equipped: ${item.name}`} onClick={props.onEquip}>
          <span class="inv-check" aria-hidden="true">
            {item.equipped ? '✓' : ''}
          </span>
          Equipped
        </button>
      </div>

      {props.confirming ? (
        <div class="danger-box inv-confirm" role="group" aria-label={`Delete ${item.name}?`}>
          <p>
            <strong>Delete “{item.name}”?</strong> This can’t be undone.
          </p>
          <div class="inv-actions">
            <button ref={keepBtn} type="button" class="btn btn-secondary" onClick={props.onCancelDelete}>
              Keep it
            </button>
            <button type="button" class="btn btn-danger" onClick={props.onConfirmDelete}>
              Delete
            </button>
          </div>
        </div>
      ) : (
        <div class="inv-actions">
          <button id={`inv-edit-${item.id}`} type="button" class="btn btn-secondary" aria-label={`Edit ${item.name}`} onClick={props.onEdit}>
            Edit
          </button>
          <button type="button" class="btn btn-secondary inv-delete" aria-label={`Delete ${item.name}`} onClick={props.onDelete}>
            Delete
          </button>
        </div>
      )}
    </article>
  );
}

function ItemForm(props: {
  title: string;
  initial: ItemDraft;
  submitLabel: string;
  onSubmit: (d: ItemDraft) => void;
  onCancel: () => void;
}) {
  const [d, setD] = useState<ItemDraft>(props.initial);
  const [tried, setTried] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => nameInput.current?.focus(), []);
  const problems = draftProblems(d);
  const shown = tried ? problems : {};
  const set = (patch: Partial<ItemDraft>) => setD((old) => ({ ...old, ...patch }));
  const qty = Number(d.quantity);

  return (
    <form
      class="panel inv-form"
      aria-label={props.title}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.keys(problems).length === 0) props.onSubmit(d);
        else nameInput.current?.focus();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') props.onCancel();
      }}
    >
      <h3 class="inv-form-title">{props.title}</h3>
      <div class="field">
        <label for="inv-f-name">Name</label>
        <input
          ref={nameInput}
          id="inv-f-name"
          type="text"
          value={d.name}
          maxLength={MAX_ITEM_NAME + 20}
          autoComplete="off"
          aria-invalid={!!shown.name}
          aria-describedby={shown.name ? 'inv-f-name-err' : undefined}
          onInput={(e) => set({ name: e.currentTarget.value })}
        />
        {shown.name && (
          <p id="inv-f-name-err" class="field-error" role="alert">
            {shown.name}
          </p>
        )}
      </div>
      <div class="field">
        <label for="inv-f-qty">Quantity</label>
        <div class="stepper">
          <button
            type="button"
            class="btn btn-secondary inv-qty-btn"
            aria-label="One less"
            onClick={() => set({ quantity: String(Number.isFinite(qty) ? Math.max(0, Math.floor(qty) - 1) : 0) })}
          >
            −
          </button>
          <input
            id="inv-f-qty"
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_QUANTITY}
            step={1}
            value={d.quantity}
            aria-invalid={!!shown.quantity}
            aria-describedby={shown.quantity ? 'inv-f-qty-err' : undefined}
            onInput={(e) => set({ quantity: e.currentTarget.value })}
          />
          <button
            type="button"
            class="btn btn-secondary inv-qty-btn"
            aria-label="One more"
            onClick={() => set({ quantity: String(Number.isFinite(qty) ? Math.min(MAX_QUANTITY, Math.floor(qty) + 1) : 1) })}
          >
            +
          </button>
        </div>
        {shown.quantity && (
          <p id="inv-f-qty-err" class="field-error" role="alert">
            {shown.quantity}
          </p>
        )}
      </div>
      <div class="field">
        <label for="inv-f-notes">
          Notes <span class="muted">(optional)</span>
        </label>
        <textarea
          id="inv-f-notes"
          rows={3}
          value={d.notes}
          maxLength={MAX_ITEM_NOTES}
          placeholder="e.g. +1, attuned, 50 ft of hemp"
          onInput={(e) => set({ notes: e.currentTarget.value })}
        />
        {shown.notes && (
          <p class="field-error" role="alert">
            {shown.notes}
          </p>
        )}
      </div>
      <label class="inv-form-equip">
        <input type="checkbox" checked={d.equipped} onChange={(e) => set({ equipped: e.currentTarget.checked })} />
        Equipped (worn or in hand)
      </label>
      <div class="inv-actions">
        <button type="button" class="btn btn-secondary" onClick={props.onCancel}>
          Cancel
        </button>
        <button type="submit" class="btn btn-primary">
          {props.submitLabel}
        </button>
      </div>
    </form>
  );
}
