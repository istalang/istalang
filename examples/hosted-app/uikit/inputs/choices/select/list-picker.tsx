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
 * - **One box** (the input's, control.ts) holds what is picked: a multi-select's tags sit in it
 *   before its button or its search, and the list opens as wide as the box (`triggerRef`).
 * - **Enter presses the first match** when typing has highlighted none (react-aria highlights an
 *   item only by arrow keys), and an item's label marks what was typed in it.
 * - **One match rule** (`Contains`): react-aria's own filter, case- and accent-blind in the locale,
 *   is what filters the list, what Enter takes and what an item marks, so "cafe" finds "Café".
 */

import { Check, ChevronDown } from 'lucide-react';
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useContext,
  useId,
  useRef,
  useState,
} from 'react';
import {
  Button,
  ComboBox,
  ComboBoxStateContext,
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
  useFilter,
} from 'react-aria-components';
import { focusRing } from '../../../actions/button/button.tsx';
import { CloseButton } from '../../../actions/glyph-buttons.tsx';
import { groupTitleClass } from '../../../actions/menu-group/menu-group.tsx';
import type { DrawnProps, Edited } from '../../../kit/ui.ts';
import { Overlay } from '../../../overlays/overlay.tsx';
import type { ChoiceValue } from '../../../values/option/choice-value.ts';
import { choiceText } from '../../../values/option/choice-value.ts';
import { type Option, OptionLabel } from '../../../values/option/option.tsx';
import { sameValue, valueKey, valueOfKey } from '../../../values/picked/value-key.ts';
import { controlFrame, controlStates, controlText } from '../../field/control.ts';
import { describedBy, Field, type FieldFrame, fixed } from '../../field/field.tsx';
import type { listProps } from './list-props.ts';

/** What a list is drawn with besides its field props. */
type List = DrawnProps<typeof listProps>;

/** How many options a list holds before it is searchable unless told. */
const SEARCHABLE_PAST = 8;

/** The key of the item that creates what was typed: no option's key (its JSON) starts with a NUL. */
const CREATE = '\u0000create';

const NO_OPTIONS = 'No options';
const LOADING = 'Loading…';

const everyOption = ({ options, groups }: List) => [
  ...options,
  ...groups.flatMap(({ options: grouped }) => grouped),
];

/** `value`'s label among `options`, or the value as text (a created one is the text typed). */
const labelOf = (options: readonly Option[], value: ChoiceValue) =>
  options.find((each) => sameValue(each.value, value))?.label ?? choiceText(value);

const itemClass =
  'flex items-start gap-2 rounded-item px-2.5 py-2 text-row text-ink-1 outline-none data-focused:bg-surface-container data-disabled:opacity-45 data-selected:font-medium';

/** Whether a text holds what was typed: react-aria's filter, case- and accent-blind. */
type Contains = (text: string, typed: string) => boolean;

/** The list's one match rule (`Contains`). */
const useContains = (): Contains => useFilter({ sensitivity: 'base' }).contains;

/**
 * What Enter takes when typing highlighted nothing: the first option the list's filter keeps (the
 * first the view gave, when it searches), else the item creating it; nothing before typing.
 */
const enterTakes = (
  options: readonly Option[],
  typed: string | null,
  creating: string | null,
  filter: Contains,
) => {
  if (typed === null || typed === '') {
    return null;
  }
  const first = options.find((each) => filter(each.label, typed));
  if (first !== undefined) {
    return valueKey(first.value);
  }
  return creating === null ? null : CREATE;
};

/** Where the first stretch of `label` as long as `typed` matches it, or -1. */
function matchAt(label: string, typed: string, contains: Contains) {
  for (let at = 0; at + typed.length <= label.length; at += 1) {
    if (contains(label.slice(at, at + typed.length), typed)) {
      return at;
    }
  }
  return -1;
}

/** `label` with the first stretch matching what was typed marked. */
function Marked({ label, typed }: { readonly label: string; readonly typed: string }) {
  const contains = useContains();
  const at = typed === '' ? -1 : matchAt(label, typed, contains);
  if (at < 0) {
    return label;
  }
  return (
    <>
      {label.slice(0, at)}
      <b className="font-semibold">{label.slice(at, at + typed.length)}</b>
      {label.slice(at + typed.length)}
    </>
  );
}

function Item({ option, typed }: { readonly option: Option; readonly typed: string }) {
  return (
    <ListBoxItem
      aria-label={option.label}
      className={itemClass}
      id={valueKey(option.value)}
      textValue={option.label}
    >
      {({ isSelected }) => (
        <>
          <OptionLabel
            option={{ ...option, label: <Marked label={option.label} typed={typed} /> }}
          />
          {isSelected ? <Check aria-hidden="true" className="ms-auto size-4 shrink-0" /> : null}
        </>
      )}
    </ListBoxItem>
  );
}

/** The list's items: its options, then its groups under their titles, then `Add "…"`. */
function Items({
  list,
  creating,
  typed = '',
}: {
  readonly list: List;
  readonly creating: string | null;
  readonly typed?: string;
}) {
  return (
    <ListBox className="flex max-h-72 flex-col outline-none" renderEmptyState={() => <Empty />}>
      {list.options.map((each) => (
        <Item key={valueKey(each.value)} option={each} typed={typed} />
      ))}
      {list.groups.map(({ group, options }) => (
        <ListBoxSection key={group}>
          <Header className={groupTitleClass}>{group}</Header>
          {options.map((each) => (
            <Item key={valueKey(each.value)} option={each} typed={typed} />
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
  readonly picked: readonly ChoiceValue[];
  readonly pick: (values: ChoiceValue[]) => void;
  readonly disabled: boolean;
}) {
  if (picked.length === 0) {
    return null;
  }
  return (
    <TagGroup
      aria-label="Picked"
      {...(disabled
        ? {}
        : { onRemove: (keys) => pick(picked.filter((each) => !keys.has(valueKey(each)))) })}
    >
      <TagList className="flex flex-wrap gap-1.5">
        {picked.map((value) => (
          <Tag
            className="flex h-6.5 items-center gap-1 rounded-sm bg-surface-container ps-2.25 pe-1 font-medium text-ink-1 text-sm outline-none"
            id={valueKey(value)}
            key={valueKey(value)}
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

/** Keys picked, as react-aria gives them. */
const keysOf = (keys: Key | readonly Key[] | null): readonly Key[] => {
  if (keys === null) {
    return [];
  }
  return typeof keys === 'object' ? keys : [keys];
};

/** The keys of what is picked, as the list's items are keyed. */
const keysPicked = (picked: readonly ChoiceValue[]) => picked.map(valueKey);

export interface PickerProps {
  readonly frame: FieldFrame;
  readonly list: List;
  readonly multiple: boolean;
  /** What is picked: one value at most unless `multiple`. */
  readonly picked: Edited<ChoiceValue[]>;
}

/** A select's or a multi-select's picker, in its frame. */
export function ListPicker(props: PickerProps) {
  const { frame, list, multiple, picked } = props;
  const id = useId();
  const options = everyOption(list);
  const searchable =
    list.search !== null || list.creatable || (list.searchable ?? options.length > SEARCHABLE_PAST);
  const box = useRef<HTMLDivElement>(null);
  const tags = multiple ? (
    <Tags disabled={fixed(frame)} options={options} pick={picked.edit} picked={picked.value} />
  ) : null;
  return (
    <Field frame={frame} id={id}>
      <div
        className={`${controlFrame} ${multiple ? 'flex-wrap py-0.5 ps-1.5' : ''}`}
        ref={box}
        {...controlStates(frame)}
      >
        {tags}
        {searchable ? (
          <Searched {...props} box={box} id={id} />
        ) : (
          <Listed {...props} box={box} id={id} />
        )}
      </div>
    </Field>
  );
}

/** Where a picker draws: its id, and the box its list lines up with. */
interface Placed {
  readonly id: string;
  readonly box: RefObject<HTMLDivElement | null>;
}

/** What picking `keys` among `options` hands on: each key's option's value, what was typed where
 * the create item was picked, and a pick no option has any longer kept as it was. */
const picking =
  ({ value, edit }: PickerProps['picked'], options: readonly Option[], created: string) =>
  (keys: Key | readonly Key[] | null) =>
    edit(
      keysOf(keys).map((key) =>
        key === CREATE
          ? created
          : (valueOfKey(
              options.map((each) => each.value),
              key,
            ) ?? valueOfKey(value, key)),
      ),
    );

/** What a multi-select's button or search says once something is picked. */
const ADD_MORE = 'Add…';

/** What a control with nothing typed or shown says: that it loads, else, once a multi-select holds
 * picks, that more can be added, else its placeholder. */
const promptOf = (list: List, multiple: boolean, picked: readonly ChoiceValue[]) => {
  if (list.loading) {
    return LOADING;
  }
  return multiple && picked.length > 0 ? ADD_MORE : list.placeholder;
};

/** A list opened from a button showing what is picked (a multi-select's tags show it instead). */
function Listed({ frame, list, multiple, picked, id, box }: PickerProps & Placed) {
  const options = everyOption(list);
  const shown: ReactNode =
    list.loading || multiple || picked.value.length === 0 ? (
      <span className="text-ink-3">{promptOf(list, multiple, picked.value)}</span>
    ) : (
      picked.value.map((each) => labelOf(options, each)).join(', ')
    );
  return (
    <Select
      aria-label={frame.label}
      className="flex min-w-0 flex-1 self-stretch"
      isDisabled={fixed(frame)}
      onChange={picking(picked, options, '')}
      selectionMode={multiple ? 'multiple' : 'single'}
      value={multiple ? keysPicked(picked.value) : (keysPicked(picked.value)[0] ?? null)}
    >
      <Button
        {...describedBy(id, frame)}
        className={`flex min-w-0 flex-1 items-center justify-between gap-2 self-stretch text-start outline-none ${multiple ? 'ps-1.5' : ''}`}
      >
        <span className="truncate">{shown}</span>
        {chevron}
      </Button>
      <Overlay placement="bottom start" triggerRef={box}>
        <Items creating={null} list={list} />
      </Overlay>
    </Select>
  );
}

/**
 * A combo box's input whose Enter, when typing highlighted no item, presses `taken` as a click on
 * it would, ahead of react-aria's own Enter, which would commit nothing picked.
 */
function SearchInput({
  taken,
  ...input
}: ComponentProps<typeof Input> & { readonly taken: string | null }) {
  const state = useContext(ComboBoxStateContext);
  return (
    <Input
      {...input}
      onKeyDownCapture={(event) => {
        if (
          event.key !== 'Enter' ||
          taken === null ||
          state === null ||
          state.selectionManager.focusedKey !== null
        ) {
          return;
        }
        event.stopPropagation();
        event.preventDefault();
        state.selectionManager.select(taken);
      }}
    />
  );
}

/**
 * A list searched by what is typed into its control: what was typed while it is being edited, else
 * the picked value's label (a select's), drawn from what is picked now, so a view that changes it is
 * shown.
 */
function Searched(props: PickerProps & Placed) {
  const { frame, list, multiple, picked, box } = props;
  const options = everyOption(list);
  const [typed, setTyped] = useState<string | null>(null);
  const [first] = picked.value;
  const text = typed ?? (multiple || first === undefined ? '' : labelOf(options, first));
  const contains = useContains();
  /** What the list keeps of its options: those matching, unless its view searched them. */
  const filter: Contains = list.search === null ? contains : () => true;
  const creating =
    list.creatable && text !== '' && !options.some(({ label }) => label === text) ? text : null;
  return (
    <ComboBox
      allowsEmptyCollection={true}
      aria-label={frame.label}
      className="flex min-w-0 flex-1 self-stretch"
      defaultFilter={filter}
      inputValue={text}
      isDisabled={fixed(frame)}
      isReadOnly={frame.readOnly}
      menuTrigger="focus"
      onChange={(keys) => {
        setTyped(null);
        picking(picked, options, text)(keys);
      }}
      onInputChange={(input) => {
        setTyped(input);
        list.search?.edit(input);
      }}
      selectionMode={multiple ? 'multiple' : 'single'}
      value={multiple ? keysPicked(picked.value) : (keysPicked(picked.value)[0] ?? null)}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 self-stretch">
        <SearchInput
          {...describedBy(props.id, frame)}
          className={`${controlText} ${multiple ? 'ps-1.5' : ''}`}
          onBlur={() => setTyped(null)}
          placeholder={promptOf(list, multiple, picked.value)}
          taken={enterTakes(options, typed, creating, filter)}
        />
        <Button className={`rounded-sm ${focusRing}`}>{chevron}</Button>
      </div>
      <Overlay placement="bottom start" triggerRef={box}>
        <Items creating={creating} list={list} typed={typed ?? ''} />
      </Overlay>
    </ComboBox>
  );
}
