/**
 * What SingleSelect and MultiSelect draw (single-select/single-select.schema.ts), one picker for
 * both: react-aria's select, or its combo box when the list is searchable, in the field frame, its
 * list in the kit's overlay.
 *
 * - **What is picked** is handed on whole (`pick`), as the value the field binds: one value or none
 *   for a single select, every value for a multi-select, whose picks also show as removable tags.
 * - **Searching:** with `search` bound, what is typed goes to the view and the list shows the
 *   options it gives, unfiltered; otherwise react-aria filters by label as it is typed.
 * - **Creating:** a creatable list offers `Add "…"` for typed text no option has, which is picked
 *   as a value of its own; a value no option has reads as itself.
 */

import { Check, ChevronDown } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import {
  Button,
  ComboBox,
  Header,
  Input,
  type Key,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  Select,
  Tag,
  TagGroup,
  TagList,
} from 'react-aria-components';
import { focusRing } from '../../../actions/button/button.tsx';
import { CloseButton } from '../../../actions/glyph-buttons.tsx';
import type { DrawnProps, Edited } from '../../../kit/ui.ts';
import { Overlay } from '../../../overlays/overlay.tsx';
import { type Option, OptionLabel } from '../../../values/option/option.tsx';
import { controlClass } from '../../field/control.ts';
import { describedBy, Field, type FieldFrame, fixed } from '../../field/field.tsx';
import type { listProps } from './list-props.ts';

/** What a list is drawn with besides its field props. */
type List = DrawnProps<typeof listProps>;

/** How many options a list holds before it is searchable unless told. */
const SEARCHABLE_PAST = 8;

/** The key of the item that creates what was typed: no option's value starts with a NUL. */
const CREATE = '\u0000create';

const NO_OPTIONS = 'No options';
const LOADING = 'Loading…';

const everyOption = ({ options, groups }: List) => [
  ...options,
  ...groups.flatMap(({ options: grouped }) => grouped),
];

/** `value`'s label among `options`, or the value itself. */
const labelOf = (options: readonly Option[], value: string) =>
  options.find((each) => each.value === value)?.label ?? value;

const itemClass =
  'flex cursor-default items-start gap-2 rounded-md px-2.5 py-2 text-row text-ink-1 outline-none data-focused:bg-surface-container-low data-disabled:opacity-45 data-selected:font-medium';

function Item({ option }: { readonly option: Option }) {
  return (
    <ListBoxItem className={itemClass} id={option.value} textValue={option.label}>
      {({ isSelected }) => (
        <>
          <OptionLabel option={option} />
          {isSelected ? <Check aria-hidden="true" className="size-4" /> : null}
        </>
      )}
    </ListBoxItem>
  );
}

/** The list's items: its options, then its groups under their titles, then `Add "…"`. */
function Items({ list, creating }: { readonly list: List; readonly creating: string | null }) {
  return (
    <ListBox className="flex max-h-72 flex-col outline-none" renderEmptyState={() => <Empty />}>
      {list.options.map((each) => (
        <Item key={each.value} option={each} />
      ))}
      {list.groups.map(({ group, options }) => (
        <ListBoxSection key={group}>
          <Header className="px-2.5 pt-2 pb-1 font-medium text-badge text-ink-caption uppercase">
            {group}
          </Header>
          {options.map((each) => (
            <Item key={each.value} option={each} />
          ))}
        </ListBoxSection>
      ))}
      {creating === null ? null : (
        <ListBoxItem className={itemClass} id={CREATE} textValue={creating}>
          {`Add "${creating}"`}
        </ListBoxItem>
      )}
    </ListBox>
  );
}

function Empty() {
  return <p className="px-2.5 py-2 text-ink-3 text-row">{NO_OPTIONS}</p>;
}

const chevron = <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-ink-3" />;

/** The values picked, as removable tags. */
function Tags({
  options,
  picked,
  pick,
  disabled,
}: {
  readonly options: readonly Option[];
  readonly picked: readonly string[];
  readonly pick: (values: string[]) => void;
  readonly disabled: boolean;
}) {
  if (picked.length === 0) {
    return null;
  }
  return (
    <TagGroup
      aria-label="Picked"
      {...(disabled ? {} : { onRemove: (keys) => pick(picked.filter((each) => !keys.has(each))) })}
    >
      <TagList className="flex flex-wrap gap-1.5">
        {picked.map((value) => (
          <Tag
            className="flex items-center gap-1 rounded-md bg-surface-container px-2 py-0.5 text-badge text-ink-1 outline-none"
            id={value}
            key={value}
            textValue={labelOf(options, value)}
          >
            {labelOf(options, value)}
            {disabled ? null : (
              <CloseButton
                compact={true}
                label={`Remove ${labelOf(options, value)}`}
                slot="remove"
              />
            )}
          </Tag>
        ))}
      </TagList>
    </TagGroup>
  );
}

/** Keys picked as the values they are. */
const valuesOf = (keys: Key | readonly Key[] | null) =>
  keys === null ? [] : (Array.isArray(keys) ? keys : [keys]).map(String);

export interface PickerProps {
  readonly frame: FieldFrame;
  readonly list: List;
  readonly multiple: boolean;
  /** What is picked: one value at most unless `multiple`. */
  readonly picked: Edited<string[]>;
}

/** A select's or a multi-select's picker, in its frame. */
export function ListPicker(props: PickerProps) {
  const { frame, list, multiple, picked } = props;
  const id = useId();
  const options = everyOption(list);
  const searchable =
    list.search !== null || list.creatable || (list.searchable ?? options.length > SEARCHABLE_PAST);
  return (
    <Field frame={frame} id={id}>
      {searchable ? <Searched {...props} id={id} /> : <Listed {...props} id={id} />}
      {multiple ? (
        <Tags disabled={fixed(frame)} options={options} pick={picked.edit} picked={picked.value} />
      ) : null}
    </Field>
  );
}

/** What picking `keys` hands on: what was typed, where the create item was picked. */
const picking =
  ({ edit }: PickerProps['picked'], created: string) =>
  (keys: Key | readonly Key[] | null) =>
    edit(valuesOf(keys).map((each) => (each === CREATE ? created : each)));

/** A list opened from a button showing what is picked. */
function Listed({ frame, list, multiple, picked, id }: PickerProps & { readonly id: string }) {
  const options = everyOption(list);
  const shown: ReactNode =
    picked.value.length === 0 ? (
      <span className="text-ink-3">{list.placeholder}</span>
    ) : (
      picked.value.map((each) => labelOf(options, each)).join(', ')
    );
  return (
    <Select
      aria-label={frame.label}
      isDisabled={fixed(frame)}
      onChange={picking(picked, '')}
      selectionMode={multiple ? 'multiple' : 'single'}
      value={multiple ? picked.value : (picked.value[0] ?? null)}
    >
      <Button
        {...describedBy(id, frame)}
        className={`${controlClass} flex items-center justify-between gap-2 text-start`}
      >
        <span className="truncate">{list.loading ? LOADING : shown}</span>
        {chevron}
      </Button>
      <Overlay placement="bottom start">
        <Items creating={null} list={list} />
      </Overlay>
    </Select>
  );
}

/**
 * A list searched by what is typed into its control: what was typed while it is being edited, else
 * the picked value's label (a select's), drawn from what is picked now, so a view that changes it is
 * shown.
 */
function Searched(props: PickerProps & { readonly id: string }) {
  const { frame, list, multiple, picked } = props;
  const options = everyOption(list);
  const [typed, setTyped] = useState<string | null>(null);
  const [first] = picked.value;
  const text = typed ?? (multiple || first === undefined ? '' : labelOf(options, first));
  const creating =
    list.creatable && text !== '' && !options.some(({ label }) => label === text) ? text : null;
  return (
    <ComboBox
      allowsEmptyCollection={true}
      aria-label={frame.label}
      {...(list.search === null ? {} : { defaultFilter: () => true })}
      inputValue={text}
      isDisabled={fixed(frame)}
      isReadOnly={frame.readOnly}
      menuTrigger="focus"
      onChange={(keys) => {
        setTyped(null);
        picking(picked, text)(keys);
      }}
      onInputChange={(input) => {
        setTyped(input);
        list.search?.edit(input);
      }}
      selectionMode={multiple ? 'multiple' : 'single'}
      value={multiple ? picked.value : (picked.value[0] ?? null)}
    >
      <div
        className={`${controlClass} flex items-center gap-2 focus-within:ring-3 focus-within:ring-focus-ring`}
      >
        <Input
          {...describedBy(props.id, frame)}
          className="min-w-0 flex-1 bg-transparent outline-none"
          onBlur={() => setTyped(null)}
          placeholder={list.loading ? LOADING : list.placeholder}
        />
        <Button className={`rounded-sm ${focusRing}`}>{chevron}</Button>
      </div>
      <Overlay placement="bottom start">
        <Items creating={creating} list={list} />
      </Overlay>
    </ComboBox>
  );
}
