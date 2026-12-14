import {afterEach, describe, expect, test} from 'bun:test';
import * as THREE from 'three';
import {withTemporaryAnimationPose} from '@/src/blockbench/render';
import {createHostMocks} from './helpers/host';

const {setGlobal, restore} = createHostMocks();
afterEach(restore);

function fixture() {
  setGlobal('THREE', THREE);
  const root = new THREE.Object3D();
  const child = new THREE.Object3D();
  child.position.set(1, 2, 3);
  child.visible = true;
  root.add(child);
  const previousAnimation = {uuid: 'idle', selected: true};
  const sampledAnimation = {uuid: 'walk', selected: false};
  const project = {
    uuid: 'project',
    model_3d: root,
    animations: [previousAnimation, sampledAnimation],
  } as unknown as ModelProject;

  const blockbench = {Project: project};
  const animationHost = {selected: previousAnimation};
  const timeline = {
    time: 4,
    setTime(value: number) {
      this.time = value;
    },
  };
  const animator = {
    showDefaultPose() {
      child.position.set(0, 0, 0);
    },
    preview() {
      child.position.set(12, 13, 14);
      child.visible = false;
      previousAnimation.selected = false;
      sampledAnimation.selected = true;
    },
  };
  setGlobal('Blockbench', blockbench);
  setGlobal('Animation', animationHost);
  setGlobal('Timeline', timeline);
  setGlobal('Animator', animator);
  return {
    child,
    previousAnimation,
    sampledAnimation,
    project,
    animationHost,
    timeline,
  };
}

function expectRestored(f: ReturnType<typeof fixture>): void {
  expect(f.child.position.toArray()).toEqual([1, 2, 3]);
  expect(f.child.visible).toBe(true);
  expect(f.animationHost.selected).toBe(f.previousAnimation);
  expect(f.timeline.time).toBe(4);
  expect([f.previousAnimation.selected, f.sampledAnimation.selected]).toEqual([
    true,
    false,
  ]);
}

describe('temporary animation sampling', () => {
  test('exposes the requested pose only inside the callback and restores afterward', () => {
    const f = fixture();
    const observed = withTemporaryAnimationPose(
      f.project,
      'walk',
      0.75,
      () => ({
        position: f.child.position.toArray(),
        visible: f.child.visible,
        selected: f.animationHost.selected,
        time: f.timeline.time,
      }),
    );

    expect(observed).toEqual({
      position: [12, 13, 14],
      visible: false,
      selected: f.sampledAnimation,
      time: 0.75,
    });
    expectRestored(f);
  });

  test('restores transforms, selection, and time when the callback throws', () => {
    const f = fixture();
    expect(() =>
      withTemporaryAnimationPose(f.project, 'walk', 1.25, () => {
        throw new Error('capture failed');
      }),
    ).toThrow('capture failed');
    expectRestored(f);
  });
});
