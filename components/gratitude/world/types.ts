/* The shapes of what chortenScene.ts hands the world's builders. Types only: each
   uniform bundle is still one object, made in the scene and passed by reference. */
import type * as THREE from "three";

export type U<T> = { value: T };
export type Hex = (h: number) => THREE.Color;
export type Shared = { uTime: U<number>; uScale: U<number> };
export type Night = {
  uMoon: U<THREE.Vector3>;
  uMoonCol: U<THREE.Vector3>;
  uAmbient: U<THREE.Vector3>;
  uNight: U<THREE.Color>;
  uHaze: U<THREE.Color>;
  uFogNear: U<number>;
  uFogFar: U<number>;
  uShow: U<number>;
};
export type Solo = { uSolo: U<number>; uDim: U<number>; uSoloAt: U<THREE.Vector3> };
export type RipU = { uRipple: U<THREE.Texture | null>; uRipBox: U<THREE.Vector4> };
export type PushU = { uPointer: U<THREE.Vector3>; uPush: U<number>; uPushR: U<number> };
export type CrowdMap = {
  uCrowd: U<THREE.Texture | null>;
  uCrowdBox: U<THREE.Vector4>;
  uCrowdOn: U<number>;
  uGatherT: U<number>;
  uOrbWarm: U<THREE.Color>;
  uGroups: U<THREE.Vector4[]>;
  uGroupTurn: U<number[]>;
};
export type ChShadow = { uChShadow: U<THREE.Texture | null>; uChBox: U<THREE.Vector4>; uChAmt: U<number> };
export type Seat = { x: number; y: number; z: number; yaw: number; group: number };
export type Layer = (
  attrs: Record<string, [Float32Array, number]>,
  vert: string,
  frag: string,
  uniforms: Record<string, THREE.IUniform>,
) => { g: THREE.BufferGeometry; m: THREE.ShaderMaterial };
export type GroundSnap = (
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  over: number,
  near: number,
) => { uGround: U<THREE.Texture>; uGroundBox: U<THREE.Vector4> };
export type NearOnly = { mesh: THREE.Object3D; c: THREE.Vector3; reach: number }[];
