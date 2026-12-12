START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261211232158_WhatsAppRespuestaAutomatica') THEN
    CREATE TABLE public.whatsapp_respuesta_automatica (
        telefono character varying(20) NOT NULL,
        ultima_respuesta_utc timestamp with time zone NOT NULL,
        ultimo_mensaje_id character varying(512) NOT NULL,
        CONSTRAINT "PK_whatsapp_respuesta_automatica" PRIMARY KEY (telefono)
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261211232158_WhatsAppRespuestaAutomatica') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261211232158_WhatsAppRespuestaAutomatica', '10.0.9');
    END IF;
END $EF$;
COMMIT;

