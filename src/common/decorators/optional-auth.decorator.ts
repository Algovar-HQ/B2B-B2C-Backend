import { SetMetadata } from '@nestjs/common';

export const IS_OPTIONAL_AUTH_KEY = 'isOptionalAuth';

/**
 * Allows a `@Public()` route to still hydrate `request.user` when a valid Bearer token
 * is sent (e.g., so catalog/pricing endpoints can show B2B pricing to verified buyers).
 */
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH_KEY, true);
