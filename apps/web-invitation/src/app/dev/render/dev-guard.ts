import { notFound } from 'next/navigation';

/** The fixture route exists for tests only: a production build answers 404. */
export function assertDevOnly(nodeEnv: string | undefined = process.env.NODE_ENV): void {
  if (nodeEnv === 'production') notFound();
}
