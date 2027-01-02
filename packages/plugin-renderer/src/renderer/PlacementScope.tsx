import {
  createContext,
  createMemo,
  useContext,
} from 'solid-js';
import type {
  Accessor,
  ParentProps,
} from 'solid-js';
import {
  placeWithin,
  SCREEN,
} from './placement';
import type {
  Placement,
  PlacementStep,
} from './placement';

const PlacementContext = createContext<Accessor<Placement>>(() => SCREEN);

/** The placement of the channels inside the scopes around the caller. */
export function usePlacement(): Accessor<Placement> {
  return useContext(PlacementContext);
}

/** Draws nothing. It tells the channels inside where the element around them is and what it is above. */
export function PlacementScope(props: ParentProps<PlacementStep>) {
  const parent = usePlacement();
  const placement = createMemo(() => placeWithin(
    parent(),
    {
      frame: props.frame,
      order: props.order,
      hidden: props.hidden,
    },
  ));
  return (
    <PlacementContext.Provider value={placement}>
      {props.children}
    </PlacementContext.Provider>
  );
}
