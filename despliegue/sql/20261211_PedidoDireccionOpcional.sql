START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261212015252_PedidoDireccionOpcional') THEN
    ALTER TABLE public.pedido_catalogo DROP CONSTRAINT "CK_pedido_catalogo_contacto";
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261212015252_PedidoDireccionOpcional') THEN
    ALTER TABLE public.pedido_catalogo ADD CONSTRAINT "CK_pedido_catalogo_contacto" CHECK (length(btrim(nombre_cliente)) > 0 AND length(btrim(telefono)) > 0);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261212015252_PedidoDireccionOpcional') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261212015252_PedidoDireccionOpcional', '10.0.9');
    END IF;
END $EF$;
COMMIT;

