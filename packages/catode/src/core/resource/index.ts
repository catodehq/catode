export {
  ACTION_NAME_RULE,
  GENERATED_VERBS,
  actionsOf,
  invalidActionName,
  takesKeyAlone,
} from './actions';
export type { GeneratedVerb } from './actions';
export {
  RESERVED_API_NAMES,
  apiNames,
} from './apiNames';
export type { ReservedApiName } from './apiNames';
export {
  createBody,
  updateBody,
} from './bodies';
export { describeResource } from './describe';
export type {
  CollectionDescription,
  CollectionResource,
  ResourceAction,
  ResourceDescription,
  ResourceDescriptor,
  ResourcePage,
  SingletonDescription,
  SingletonResource,
} from './types';
