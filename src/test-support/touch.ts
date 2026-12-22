/*
 * A finger for a component test, in either engine. Desktop WebKit has the touch events but no `Touch`
 * constructor, so there a plain object stands in for the point and is put on the event by hand.
 */
type Finger = Pick<TouchInit, 'identifier' | 'target'> & Partial<TouchInit>;

const canBuildTouch = ((): boolean => {
	try {
		return !!new Touch({ identifier: 0, target: document.body });
	} catch {
		return false;
	}
})();

export function touchPoint(init: Finger): Touch {
	if (canBuildTouch) return new Touch(init);
	const point: Touch = {
		clientX: 0,
		clientY: 0,
		pageX: 0,
		pageY: 0,
		screenX: 0,
		screenY: 0,
		radiusX: 0,
		radiusY: 0,
		rotationAngle: 0,
		force: 0,
		...init,
	};
	return point;
}

/** What a `TouchList` answers, over a plain array. */
const listOf = (points: Touch[]) =>
	Object.assign([...points], { item: (index: number) => points[index] ?? null });

export function touchEvent(type: string, init: TouchEventInit): Event {
	if (canBuildTouch) return new TouchEvent(type, init);
	const { touches = [], changedTouches = [], targetTouches = [], ...rest } = init;
	return Object.defineProperties(new Event(type, rest), {
		touches: { value: listOf(touches) },
		changedTouches: { value: listOf(changedTouches) },
		targetTouches: { value: listOf(targetTouches) },
	});
}
