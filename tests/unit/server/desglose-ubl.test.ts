import { describe, expect, it } from 'vitest'
import { desgloseDesdeUbl } from '#/server/proveedor/factpro/desglose-ubl.ts'

const XML = `<?xml version="1.0"?>
<Invoice xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="PEN">10.00</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="PEN">100.00</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="PEN">10.00</cbc:TaxAmount>
      <cac:TaxCategory>
        <cac:TaxScheme>
          <cbc:ID>1000</cbc:ID>
        </cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:InvoiceLine>
    <cac:TaxTotal>
      <cbc:TaxAmount currencyID="PEN">10.00</cbc:TaxAmount>
      <cac:TaxSubtotal>
        <cbc:TaxableAmount currencyID="PEN">100.00</cbc:TaxableAmount>
        <cbc:TaxAmount currencyID="PEN">10.00</cbc:TaxAmount>
        <cac:TaxCategory>
          <cac:TaxScheme><cbc:ID>1000</cbc:ID></cac:TaxScheme>
        </cac:TaxCategory>
      </cac:TaxSubtotal>
    </cac:TaxTotal>
  </cac:InvoiceLine>
  <cac:LegalMonetaryTotal>
    <cbc:PayableAmount currencyID="PEN">110.00</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
</Invoice>`

describe('desglose UBL', () => {
  it('toma el impuesto de la cabecera, no el de la línea ni el 18 por ciento', () => {
    expect(desgloseDesdeUbl(XML)).toEqual({
      baseImponibleCentimos: 10_000,
      igvCentimos: 1_000,
      exoneradoCentimos: 0,
      inafectoCentimos: 0,
      icbperCentimos: 0,
      totalCentimos: 11_000,
    })
  })

  it('no inventa un desglose si el XML no trae tributos', () => {
    expect(desgloseDesdeUbl('<Invoice></Invoice>')).toBeNull()
  })
})
