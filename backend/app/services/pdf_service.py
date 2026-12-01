"""Generación del PDF de un pedido (exportación exigida por la especificación)."""

from __future__ import annotations

from io import BytesIO
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _formatear_moneda(valor: Any) -> str:
    """Formatea un monto con el formato de moneda de Costa Rica."""
    try:
        monto = int(valor or 0)
    except (TypeError, ValueError):
        return "₡0"
    return f"₡{monto:,}".replace(",", " ")


def _formatear_fecha(valor: Any) -> str:
    """Formatea una fecha o datetime a texto legible."""
    if valor is None:
        return ""
    return str(valor)


def generar_pdf_pedido(pedido: dict[str, Any]) -> bytes:
    """Genera el PDF del pedido con encabezado, líneas, envío y totales."""
    buffer = BytesIO()
    documento = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=2 * cm,
        rightMargin=2 * cm,
        topMargin=2 * cm,
        bottomMargin=2 * cm,
        title=f"Pedido {pedido.get('id')}",
    )
    estilos = getSampleStyleSheet()
    elementos: list[Any] = []

    elementos.append(Paragraph("Ludikard - Comprobante de pedido", estilos["Title"]))
    elementos.append(
        Paragraph(
            f"Pedido #{pedido.get('id', '')} &nbsp;&nbsp; Estado: {pedido.get('status', '')}",
            estilos["Heading2"],
        )
    )
    elementos.append(
        Paragraph(
            f"Fecha: {_formatear_fecha(pedido.get('created_at'))} &nbsp;&nbsp; "
            f"Cliente: {pedido.get('cliente_nombre', pedido.get('user_id', ''))}",
            estilos["Normal"],
        )
    )
    elementos.append(Spacer(1, 0.6 * cm))

    detalles = pedido.get("details") or []
    filas = [["Producto", "Cantidad", "Precio", "Subtotal"]]
    for linea in detalles:
        precio = int(linea.get("price", 0) or 0)
        cantidad = int(linea.get("quantity", 0) or 0)
        filas.append(
            [
                str(linea.get("name", "")),
                str(cantidad),
                _formatear_moneda(precio),
                _formatear_moneda(precio * cantidad),
            ]
        )

    tabla = Table(filas, colWidths=[8 * cm, 2.5 * cm, 3 * cm, 3 * cm])
    tabla.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1F4E79")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.grey),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.whitesmoke, colors.white]),
            ]
        )
    )
    elementos.append(tabla)
    elementos.append(Spacer(1, 0.6 * cm))

    envio = pedido.get("shipping") or {}
    if envio:
        elementos.append(
            Paragraph(
                "Entrega: "
                f"{envio.get('line_1', '')} {envio.get('line_2') or ''}, "
                f"{envio.get('city', '')}, {envio.get('province', '')} "
                f"C.P. {envio.get('zip_code', '')}",
                estilos["Normal"],
            )
        )
        elementos.append(Spacer(1, 0.3 * cm))

    pago = pedido.get("payment") or {}
    if pago:
        elementos.append(
            Paragraph(
                f"Pago simulado: {pago.get('method', '')} - "
                f"referencia {pago.get('reference', '')} - estado {pago.get('status', '')}",
                estilos["Normal"],
            )
        )
        elementos.append(Spacer(1, 0.3 * cm))

    filas_totales = [
        [
            "Subtotal",
            _formatear_moneda(pedido.get("subtotal", pedido.get("total_price", 0))),
        ],
        ["Descuento", _formatear_moneda(pedido.get("discount_amount", 0) or 0)],
        ["Envío", _formatear_moneda(pedido.get("shipping_cost", 0) or 0)],
        ["Total", _formatear_moneda(pedido.get("total_price", 0))],
    ]
    tabla_totales = Table(filas_totales, colWidths=[4 * cm, 4 * cm], hAlign="RIGHT")
    tabla_totales.setStyle(
        TableStyle(
            [
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("LINEABOVE", (0, -1), (-1, -1), 0.8, colors.black),
            ]
        )
    )
    elementos.append(tabla_totales)

    documento.build(elementos)
    return buffer.getvalue()
