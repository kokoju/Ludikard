/* =====================================================================
   Ludikard · V6 · Triggers
   ---------------------------------------------------------------------
   1. trg_products_auditoria_precio · AFTER UPDATE multi-fila: registra el
      cambio de precio de los productos en `dbo.audit_log`.
   2. trg_order_auditoria_estado    · AFTER UPDATE multi-fila: registra el
      cambio de estado de los pedidos en `dbo.audit_log`.
   3. trg_order_preventir_delete     · INSTEAD OF DELETE: impide el borrado
      físico de pedidos que tienen historial (código 50028).
   4. trg_address_delete_logico      · INSTEAD OF DELETE: el borrado de
      direcciones se traduce en desactivación lógica (`is_active = 0`).

   Los triggers 1 y 2 works multi-fila: comparan `inserted` con `deleted`
   mediante un JOIN por id, de modo que una sola sentencia que afecta
   varias filas genera un renglón de auditoría por cada fila modificada.

   El actor del cambio se obtiene de `SESSION_CONTEXT`, que los
   procedimientos de pedido y de producto actualizan antes de escribir
   (`ludikard_usuario_pedido` / `ludikard_usuario_producto`); además se
   guarda el login de SQL Server que ejecutó la sentencia.
   ===================================================================== */

SET NOCOUNT ON;
GO

/* ---------------------------------------------------------------------
   0. Columna adicional para el login que ejecutó el cambio (aditivo).
   --------------------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.audit_log') AND name = N'changed_by_name')
BEGIN
    ALTER TABLE dbo.audit_log ADD changed_by_name VARCHAR(128) NULL;
END
GO

/* ---------------------------------------------------------------------
   1. Auditoría multi-fila de cambios de precio
   --------------------------------------------------------------------- */
CREATE OR ALTER TRIGGER dbo.trg_products_auditoria_precio
ON dbo.products
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    INSERT INTO dbo.audit_log (entity_name, entity_id, field_name, old_value, new_value,
                                changed_by, changed_at, changed_by_name)
    SELECT N'products',
           i.id,
           N'price',
           CAST(d.price AS VARCHAR(255)),
           CAST(i.price AS VARCHAR(255)),
           TRY_CONVERT(BIGINT, SESSION_CONTEXT(N'ludikard_usuario_producto')),
           SYSDATETIME(),
           SUSER_SNAME()
    FROM inserted i
    JOIN deleted d ON d.id = i.id
    WHERE i.price <> d.price;
END
GO

/* ---------------------------------------------------------------------
   2. Auditoría multi-fila de cambios de estado del pedido
   --------------------------------------------------------------------- */
CREATE OR ALTER TRIGGER dbo.trg_order_auditoria_estado
ON dbo.[order]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    INSERT INTO dbo.audit_log (entity_name, entity_id, field_name, old_value, new_value,
                                changed_by, changed_at, changed_by_name)
    SELECT N'order',
           i.id,
           N'status',
           d.status,
           i.status,
           TRY_CONVERT(BIGINT, SESSION_CONTEXT(N'ludikard_usuario_pedido')),
           SYSDATETIME(),
           SUSER_SNAME()
    FROM inserted i
    JOIN deleted d ON d.id = i.id
    WHERE i.status <> d.status;
END
GO

/* ---------------------------------------------------------------------
   3. Borrado físico de pedidos: prohibido (tienen historial)
   --------------------------------------------------------------------- */
CREATE OR ALTER TRIGGER dbo.trg_order_preventir_delete
ON dbo.[order]
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF EXISTS (SELECT 1 FROM deleted)
        THROW 50028, '[DELETE_FISICO_PROHIBIDO] El borrado físico de pedidos está prohibido: use la cancelación o la desactivación lógica.', 1;
END
GO

/* ---------------------------------------------------------------------
   4. Borrado de direcciones: se traduce en desactivación lógica
   --------------------------------------------------------------------- */
CREATE OR ALTER TRIGGER dbo.trg_address_delete_logico
ON dbo.address
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    UPDATE a
    SET a.is_active  = 0,
        a.updated_at = SYSDATETIME()
    FROM dbo.address a
    JOIN deleted d ON d.id = a.id;
END
GO

PRINT 'Ludikard V6: triggers creados.';
GO
