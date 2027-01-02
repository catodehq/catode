/** In percent of the screen. */
export type Frame = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * Where a channel is on the screen and what it is above, as data. The page says the same with CSS;
 * a host that draws channels outside the page has only this to go by.
 */
export type Placement = {
  frame: Frame;
  /** Compared with `compareOrder`: the greater one is on top. */
  order: number[];
  hidden: boolean;
};

export type PlacementStep = {
  /** In percent of the frame around it. */
  frame?: Frame | undefined;
  /** Appended to the order around it. */
  order?: readonly number[] | undefined;
  hidden?: boolean | undefined;
};

export const SCREEN: Placement = {
  frame: {
    x: 0,
    y: 0,
    width: 100,
    height: 100,
  },
  order: [],
  hidden: false,
};

export function placeWithin(
  parent: Placement,
  step: PlacementStep,
): Placement {
  return {
    frame: step.frame === undefined
      ? parent.frame
      : frameWithin(
          parent.frame,
          step.frame,
        ),
    order: [
      ...parent.order,
      ...(step.order ?? []),
    ],
    hidden: parent.hidden || step.hidden === true,
  };
}

function frameWithin(
  parent: Frame,
  child: Frame,
): Frame {
  return {
    x: parent.x + (parent.width * child.x) / 100,
    y: parent.y + (parent.height * child.y) / 100,
    width: (parent.width * child.width) / 100,
    height: (parent.height * child.height) / 100,
  };
}

/** Element by element; of two orders where one starts with the other, the shorter is below. */
export function compareOrder(
  a: readonly number[],
  b: readonly number[],
): number {
  const shared = Math.min(
    a.length,
    b.length,
  );
  for (let index = 0; index < shared; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return a.length - b.length;
}
