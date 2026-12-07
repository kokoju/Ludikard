-- ===== Triggers de auditoría y borrado =====
/* ---------------------------------------------------------------------
   4. Borrado de direcciones: se traduce en desactivación lógica
   --------------------------------------------------------------------- */
CREATE TRIGGER dbo.trg_address_delete_logico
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

/* ---------------------------------------------------------------------
   2. Auditoría multi-fila de cambios de estado del pedido
   --------------------------------------------------------------------- */
CREATE TRIGGER dbo.trg_order_auditoria_estado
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
CREATE TRIGGER dbo.trg_order_preventir_delete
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
   1. Auditoría multi-fila de cambios de precio
   --------------------------------------------------------------------- */
CREATE TRIGGER dbo.trg_products_auditoria_precio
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
