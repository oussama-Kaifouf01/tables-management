import {
  isSheAnswersDebuggablePublicPath,
  recordSheAnswersPublicExchange,
} from '../services/sheAnswersDebugLog';

export default (_config: unknown, { strapi }: { strapi: any }) => {
  return async (ctx: any, next: any) => {
    if (!isSheAnswersDebuggablePublicPath(ctx.path)) {
      await next();
      return;
    }

    const startedAt = Date.now();
    try {
      await next();
      await recordSheAnswersPublicExchange({ strapi, ctx, startedAt });
    } catch (error) {
      await recordSheAnswersPublicExchange({ strapi, ctx, startedAt, error });
      throw error;
    }
  };
};
