// The generator's read view of a form's JSON. schema/form-spec.ts is the one statement of the
// form's rules, and validate.ts holds every input to it before the generator reads a byte, so this
// view states only what the generator walks, by property, across node kinds.
// Rejected: walking form-spec.ts's own types. They are a global script built for authoring, a
// mapped union over every field type and widget; reading them would rewrite the generator around
// narrowing, and the generator is type-checked nowhere (it runs type-stripped).

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type ExprProp = { expr: string };
export type AnyProp = Json | ExprProp;
export interface ReadNode {
  node: 'field' | 'repeat' | 'variant' | 'ref' | 'layout';
  [k: string]: any;
}
export interface ValidatedDef {
  params?: Record<string, any>;
  types?: Record<string, any>;
  root: ReadNode;
}
export interface ValidatedForm extends ValidatedDef {
  id: string;
  version: string;
  imports?: Record<string, string>;
  defs?: Record<string, ValidatedDef>;
  localization?: Record<string, Record<string, string>>;
}
