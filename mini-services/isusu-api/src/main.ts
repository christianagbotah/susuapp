import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {deploymentBoundary,verifyPostgresBoundary,RoleProof,verifySchemaBoundary,SchemaTableProof} from './config/institution-boundary';
import {prisma} from './data/persistence';
import {Prisma} from '@prisma/client';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import {initializeSubscriptionRehearsal} from './common/guards/subscription-rehearsal-reader';
import {initializeMfaRuntime} from './modules/auth/mfa-runtime';
import {auditRouteCoverage} from './common/guards/route-coverage-audit';

async function bootstrap() {
  const boundary=deploymentBoundary(process.env);
  if(boundary.kind==='postgres_preview'){
    try{
      const proof=await prisma.$queryRaw<RoleProof[]>`SELECT current_database()::text AS database, current_user::text AS role, rolsuper AS superuser, rolcreaterole AS "createRole", rolcreatedb AS "createDb", rolreplication AS replication, rolbypassrls AS "bypassRls", EXISTS(SELECT 1 FROM pg_database d WHERE left(d.datname,9)='isusupro_' AND d.datname<>current_database() AND has_database_privilege(current_user,d.datname,'CONNECT')) AS "otherInstanceConnect", EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=pg_roles.oid) AS "roleMembership", has_database_privilege(current_user,current_database(),'CREATE') AS "databaseCreate", EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND has_schema_privilege(current_user,n.oid,'CREATE')) AS "schemaCreate", EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid WHERE n.nspname='public' AND c.relowner=pg_roles.oid) AS "ownsRelations" FROM pg_roles WHERE rolname=current_user`;
      verifyPostgresBoundary(boundary,proof);
      const tables=await prisma.$queryRaw<SchemaTableProof[]>`SELECT c.relname::text AS name, has_table_privilege(current_user,c.oid,'SELECT') AS "canRead", has_table_privilege(current_user,c.oid,'INSERT') AS "canInsert", has_table_privilege(current_user,c.oid,'UPDATE') AS "canUpdate", has_table_privilege(current_user,c.oid,'DELETE') AS "canDelete" FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid WHERE n.nspname='public' AND c.relkind IN ('r','p')`;
      verifySchemaBoundary(Prisma.dmmf.datamodel.models.map(m=>m.dbName??m.name),tables);
    }catch{throw new Error('Institution database boundary not verified');}
  }
  initializeSubscriptionRehearsal(boundary,process.env);
  initializeMfaRuntime(boundary,process.env);
  const app = await NestFactory.create(AppModule, { cors: process.env.NODE_ENV !== 'production' });

  const coverage=auditRouteCoverage(app);
  new Logger('Bootstrap').log(`Verified route coverage: ${coverage.guarded} protected, ${coverage.publicRoutes} public`);
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('iSusuPro Ghana API')
    .setDescription(
      'NestJS backend for iSusuPro — a cross-platform microfinance & susu savings platform ' +
        'serving Web, Windows, macOS, Android and iOS clients.\n\n' +
        'Demo credentials: any seeded phone (e.g. 0241234567) + PIN 123456.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .setContact('iSusuPro Ghana', 'https://isusupro.gh', 'dev@isusupro.gh')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  if (process.env.NODE_ENV !== 'production') SwaggerModule.setup('api/v1/docs', app, document);

  const config = app.get(ConfigService);
  const port = config.get<number>('port') || 4000;
  await app.listen(port, process.env.API_BIND_HOST || '127.0.0.1');

  new Logger('Bootstrap').log(
    `iSusuPro API running at http://localhost:${port}/api/v1 — Swagger docs at http://localhost:${port}/api/v1/docs`,
  );
}

bootstrap();
