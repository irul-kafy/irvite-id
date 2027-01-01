import { BadRequestException } from '@nestjs/common';
import type {
  BlockSceneDto,
  ElementSceneDto,
  SceneHoldDto,
  StudioBlockDto,
  TemplateConfigDto,
} from '../dto/template-config.dto';

/** Same rules as `packages/studio/src/utils/scene.ts` (the API cannot import the studio package). */
export const SCENE_LIMITS = { maxScenes: 3, minGap: 1 } as const;

/** Camera distance between two scroll positions: the camera stands still inside a hold. */
function cameraGap(
  at: number,
  passAt: number,
  holds: readonly SceneHoldDto[],
): number {
  return holds.reduce(
    (gap, h) =>
      gap - Math.max(0, Math.min(passAt, h.to) - Math.max(at, h.from)),
    passAt - at,
  );
}

function validateBlockScene(block: StudioBlockDto, scene: BlockSceneDto): void {
  if (
    block.kind === 'cover' ||
    block.kind === 'popup' ||
    block.height.mode !== 'screen'
  ) {
    throw new BadRequestException(
      `Block ${block.id} can use scene only as a one-screen page block`,
    );
  }
  let end = 0;
  for (const hold of scene.holds ?? []) {
    if (hold.to <= hold.from || hold.from < end) {
      throw new BadRequestException(
        `Block ${block.id} scene holds must be in order and not overlap`,
      );
    }
    end = hold.to;
  }
}

function validateElementScene(
  id: string,
  scene: ElementSceneDto,
  holds: readonly SceneHoldDto[],
): void {
  if (
    scene.passAt !== undefined &&
    cameraGap(scene.at, scene.passAt, holds) < SCENE_LIMITS.minGap
  ) {
    throw new BadRequestException(
      `Element ${id} scene passAt must be further along than at`,
    );
  }
  if (scene.to !== undefined && scene.to <= (scene.from ?? 0)) {
    throw new BadRequestException(
      `Element ${id} scene to must be later than from`,
    );
  }
  if (scene.open && scene.open.to <= scene.open.from) {
    throw new BadRequestException(
      `Element ${id} scene open.to must be later than open.from`,
    );
  }
}

/** Panggung 3D: where a scene may live, and the rules between its numbers (ranges are in the DTO). */
export function validateScenes(config: TemplateConfigDto): void {
  let scenes = 0;
  for (const block of config.blocks ?? []) {
    const scene: BlockSceneDto | null | undefined = block.scene;
    if (scene !== undefined) {
      if (scene === null || config.renderRevision !== 2) {
        throw new BadRequestException(
          `Block ${block.id} can use scene only on revision 2`,
        );
      }
      validateBlockScene(block, scene);
      scenes += 1;
    }
    for (const el of block.elements) {
      const own: ElementSceneDto | null | undefined = el.scene;
      if (own === undefined) continue;
      const docked =
        el.kind === 'navMenu' ||
        (el.kind === 'musicToggle' &&
          el.musicDock !== undefined &&
          el.musicDock !== 'inline');
      if (
        own === null ||
        !scene ||
        docked ||
        (el.positionMode ?? 'free') !== 'free'
      ) {
        throw new BadRequestException(
          `Element ${el.id} can use scene only as a free element of a scene block`,
        );
      }
      validateElementScene(el.id, own, scene.holds ?? []);
    }
  }
  if (scenes > SCENE_LIMITS.maxScenes) {
    throw new BadRequestException(
      `Maximum ${SCENE_LIMITS.maxScenes} scenes allowed`,
    );
  }
}
