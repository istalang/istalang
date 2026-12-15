// The form's JSON as the generator reads it: loosely typed, since form-spec.ts has the precise types.

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type ExprProp = { expr: string };
export type AnyProp = Json | ExprProp;
export interface AnyNode {
  node: 'field' | 'repeat' | 'variant' | 'ref' | 'layout';
  [k: string]: any;
}
export interface FormDef {
  params?: Record<string, any>;
  types?: Record<string, any>;
  root: AnyNode;
}
export interface FormDocument extends FormDef {
  id: string;
  version: string;
  imports?: Record<string, string>;
  defs?: Record<string, FormDef>;
  localization?: Record<string, Record<string, string>>;
}
