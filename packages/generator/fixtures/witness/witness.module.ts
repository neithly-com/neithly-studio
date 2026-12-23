import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Module,
  type NestInterceptor,
} from "@nestjs/common";
import { APP_INTERCEPTOR, HttpAdapterHost } from "@nestjs/core";

/** Marks every answer of the API, so that the test sees it was there. */
@Injectable()
class WitnessInterceptor implements NestInterceptor {
  // Injected by its type: the build of the project has to keep it for the code of an extension too.
  constructor(private readonly host: HttpAdapterHost) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    this.host.httpAdapter.setHeader(context.switchToHttp().getResponse(), "x-witness", "seen");
    return next.handle();
  }
}

@Module({ providers: [{ provide: APP_INTERCEPTOR, useClass: WitnessInterceptor }] })
export class WitnessModule {}
