import { RequestMethod, Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

export interface ClientRoute {
  method: string;
  path: string;
}

/** Every route a controller serves, under its first prefix. */
export function clientRoutesOf(controller: Type): ClientRoute[] {
  const prefix = [
    Reflect.getMetadata(PATH_METADATA, controller) as string | string[],
  ].flat()[0];
  const handlers = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(handlers).flatMap((name) => {
    const handler = handlers[name];
    if (typeof handler !== 'function') return [];
    const method = Reflect.getMetadata(METHOD_METADATA, handler) as
      RequestMethod | undefined;
    if (method === undefined) return [];
    const path = Reflect.getMetadata(PATH_METADATA, handler) as string;
    return [
      {
        method: RequestMethod[method],
        path: `/${prefix}/${path}`
          .replace(/:\w+/g, '00000000-0000-4000-8000-000000000000')
          .replace(/\/+$/, ''),
      },
    ];
  });
}
