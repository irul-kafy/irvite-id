import { ExecutionContext, PayloadTooLargeException } from '@nestjs/common';

jest.mock('../template-package', () => {
  const actual = jest.requireActual<typeof import('../template-package')>(
    '../template-package',
  );
  return {
    ...actual,
    TEMPLATE_PACKAGE_LIMITS: {
      ...actual.TEMPLATE_PACKAGE_LIMITS,
      totalAssetBytes: 42 * 1024 * 1024,
    },
  };
});

import { MAX_UPLOAD_REQUEST_BYTES, UploadSizeGuard } from './upload-size.guard';

function contextWith(headers: Record<string, string>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
}

describe('UploadSizeGuard', () => {
  it('builds the 413 message from the configured asset total', () => {
    const guard = new UploadSizeGuard();
    const context = contextWith({
      'content-type': 'multipart/form-data; boundary=x',
      'content-length': String(MAX_UPLOAD_REQUEST_BYTES + 1),
    });

    let thrown: unknown;
    try {
      guard.canActivate(context);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(PayloadTooLargeException);
    expect((thrown as PayloadTooLargeException).message).toBe(
      'upload exceeds 42 MB in total',
    );
  });
});
