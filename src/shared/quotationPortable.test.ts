import { describe, expect, it } from 'vitest'
import {
  parseCsvText,
  portableQuotationsFromCsv,
  portableQuotationsFromJson,
  QUOTELY_QUOTATION_FORMAT
} from './quotationPortable'

describe('quotation portable import', () => {
  it('parses quoted CSV cells', () => {
    const rows = parseCsvText('a,"b,c",d\n1,"2,3",4\n')
    expect(rows[0]).toEqual(['a', 'b,c', 'd'])
    expect(rows[1]).toEqual(['1', '2,3', '4'])
  })

  it('groups a Quotely bulk CSV into quotations', () => {
    const csv = [
      'quotationNumber,revision,date,customer,salesExecutive,template,status,currency,category,description,subtype,qty,unit,rate,lineAmount,subtotal,discountTotal,grandTotal,notes',
      'SKA0010,0,2026-12-15,waswani,Sumit,Kitchen,Draft,INR,SHUTTER,Platform,Laminate,10,Sq.Ft.,100,1000,1000,0,1000,Handle with care',
      'SKA0010,0,2026-12-15,waswani,Sumit,Kitchen,Draft,INR,CABINET,Overhead,,5,Sq.Ft.,200,1000,1000,0,1000,Handle with care',
      'SKA0011,0,15/12/2026,Ada,,Kitchen,Sent,INR,SHUTTER,Door,,2,Sq.Ft.,50,100,100,0,100,'
    ].join('\n')
    const { quotations } = portableQuotationsFromCsv(csv)
    expect(quotations).toHaveLength(2)
    expect(quotations[0].quotationNumber).toBe('SKA0010')
    expect(quotations[0].items).toHaveLength(2)
    expect(quotations[0].customer.name).toBe('waswani')
    expect(quotations[0].customValues?.[0]).toEqual({ fieldKey: 'salesExecutive', value: 'Sumit' })
    expect(quotations[1].date).toBe('2026-12-15')
    expect(quotations[1].status).toBe('Sent')
  })

  it('reads a Quotely JSON export', () => {
    const { quotations } = portableQuotationsFromJson(
      JSON.stringify({
        format: QUOTELY_QUOTATION_FORMAT,
        version: 1,
        quotations: [
          {
            quotationNumber: 'SKA0009',
            date: '2026-01-02',
            customer: { name: 'Rahul' },
            items: [{ qty: 1, rate: 10, columnValues: { description: 'Tray' } }],
            charges: [{ name: 'Transport', type: 'fixed', value: 0 }]
          }
        ]
      })
    )
    expect(quotations[0].quotationNumber).toBe('SKA0009')
    expect(quotations[0].charges?.[0].name).toBe('Transport')
  })
})
