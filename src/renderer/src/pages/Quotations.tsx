import { Fragment, useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Alert from '@mui/material/Alert'
import Autocomplete from '@mui/material/Autocomplete'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import PageShell from '../layout/PageShell'
import AddIcon from '@mui/icons-material/Add'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import FileUploadOutlinedIcon from '@mui/icons-material/FileUploadOutlined'
import HistoryIcon from '@mui/icons-material/History'
import RestoreFromTrashOutlinedIcon from '@mui/icons-material/RestoreFromTrashOutlined'
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf'
import PrintIcon from '@mui/icons-material/Print'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import { QUOTATION_STATUSES } from '../../../shared/quotation'
import type { Customer, QuotationListItem, QuotationStatus } from '../../../shared/types'
import { useQuotationsStore } from '../stores/quotationsStore'

const SEARCH_DEBOUNCE_MS = 300

const wrapCellSx = { maxWidth: 140, whiteSpace: 'normal', overflowWrap: 'anywhere' as const }

function salesPersonLabel(row: QuotationListItem): string {
  const executive = row.salesExecutive?.trim()
  if (executive && executive !== '—') return executive
  const designer = row.designerName?.trim()
  if (designer && designer !== '—') return designer
  return '—'
}

function statusFilterLabel(status: QuotationStatus): string {
  if (status === 'Draft') return 'Draft (Open)'
  if (status === 'Accepted') return 'Accepted (Done)'
  return status
}

export default function QuotationsPage(): React.JSX.Element {
  const navigate = useNavigate()
  const theme = useTheme()
  const showSecondaryCols = useMediaQuery(theme.breakpoints.up('md'))
  const {

    search,
    customerId,
    status,
    dateFrom,
    dateTo,
    amountMin,
    amountMax,
    salesPerson,
    setSearch,
    setCustomerId,
    setStatus,
    setDateFrom,
    setDateTo,
    setAmountMin,
    setAmountMax,
    setSalesPerson,
    resetFilters,
    toFilters
  } = useQuotationsStore()

  const [rows, setRows] = useState<QuotationListItem[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [salesPersons, setSalesPersons] = useState<string[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [showBin, setShowBin] = useState(false)
  const [debouncedSearch, setDebouncedSearch] = useState(search)
  const [debouncedSalesPerson, setDebouncedSalesPerson] = useState(salesPerson)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSalesPerson(salesPerson), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [salesPerson])

  useEffect(() => {
    void window.api.customers.list().then(setCustomers).catch(() => setCustomers([]))
    void window.api.quotations
      .listSalesPersons()
      .then(setSalesPersons)
      .catch(() => setSalesPersons([]))
  }, [])

  const load = useCallback(async (): Promise<void> => {
    try {
      const filters = toFilters()
      filters.search = debouncedSearch.trim() || undefined
      filters.salesPerson = debouncedSalesPerson.trim() || undefined
      filters.bin = showBin
      setRows(await window.api.quotations.list(filters))
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load quotations')
    }
  }, [
    debouncedSearch,
    debouncedSalesPerson,
    toFilters,
    customerId,
    status,
    dateFrom,
    dateTo,
    amountMin,
    amountMax,
    showBin
  ])

  useEffect(() => {
    void load()
  }, [load])

  const filterFieldSx = { flex: '1 1 160px', minWidth: 0, maxWidth: { sm: 280 } }

  return (
    <PageShell
      title={showBin ? 'Deleted quotations' : 'Quotations'}
      subtitle={
        showBin
          ? 'Restore a deleted quotation to move it back into your active list.'
          : 'Create, import, finalize, duplicate, and revise customer quotations. Revisions keep the same quote number.'
      }
      actions={
        <>
          <Button
            variant={showBin ? 'contained' : 'outlined'}
            startIcon={<RestoreFromTrashOutlinedIcon />}
            onClick={() => setShowBin((open) => !open)}
          >
            {showBin ? 'Back to quotations' : 'Restore deleted'}
          </Button>
          <Button
            variant="outlined"
            startIcon={<FileUploadOutlinedIcon />}
            onClick={() => {
              setError('')
              setNotice('')
              void window.api.quotations
                .importFiles()
                .then(async (result) => {
                  if (!result) return
                  await load()
                  const names = result.imported.map((row) =>
                    row.keptOriginalNumber
                      ? row.quotationNumber
                      : `${row.sourceNumber} → ${row.quotationNumber}`
                  )
                  const parts = [
                    result.imported.length
                      ? `Imported ${result.imported.length} quotation${result.imported.length === 1 ? '' : 's'}${names.length ? `: ${names.join(', ')}` : ''}.`
                      : 'No quotations were imported.',
                    result.skipped.length ? `Skipped: ${result.skipped.join('; ')}` : '',
                    result.warnings.length ? result.warnings.join(' ') : ''
                  ].filter(Boolean)
                  setNotice(parts.join(' '))
                })
                .catch((err: unknown) =>
                  setError(err instanceof Error ? err.message : 'Import failed')
                )
            }}
          >
            Import
          </Button>
          <Button
            variant="outlined"
            startIcon={<FileDownloadOutlinedIcon />}
            onClick={() => {
              void window.api.quotations
                .exportFile()
                .catch((err: unknown) =>
                  setError(err instanceof Error ? err.message : 'Export failed')
                )
            }}
          >
            Export quotations file
          </Button>
          <Button
            variant="outlined"
            startIcon={<FileDownloadOutlinedIcon />}
            onClick={() => {
              void window.api.export
                .csv('quotations')
                .catch((err: unknown) =>
                  setError(err instanceof Error ? err.message : 'CSV export failed')
                )
            }}
          >
            Export all CSV
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => navigate('/quotations/new')}
          >
            New quotation
          </Button>
        </>
      }
    >
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack spacing={2}>
          <Typography variant="subtitle1">Filters</Typography>
          <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
            <TextField
              size="small"
              label="Quotation number"
              placeholder="QT-2026…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              sx={filterFieldSx}
            />
            <TextField
              select
              size="small"
              label="Customer"
              value={customerId === '' ? '' : String(customerId)}
              onChange={(event) =>
                setCustomerId(event.target.value === '' ? '' : Number(event.target.value))
              }
              sx={filterFieldSx}
            >
              <MenuItem value="">All customers</MenuItem>
              {customers.map((customer) => (
                <MenuItem key={customer.id} value={String(customer.id)}>
                  {customer.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="Status"
              value={status}
              onChange={(event) => setStatus(event.target.value as QuotationStatus | '')}
              sx={filterFieldSx}
            >
              <MenuItem value="">All statuses</MenuItem>
              {QUOTATION_STATUSES.map((item) => (
                <MenuItem key={item} value={item}>
                  {statusFilterLabel(item)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              size="small"
              type="date"
              label="From date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              sx={filterFieldSx}
            />
            <TextField
              size="small"
              type="date"
              label="To date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              sx={filterFieldSx}
            />
            <TextField
              size="small"
              type="number"
              label="Min amount"
              value={amountMin}
              onChange={(event) => setAmountMin(event.target.value)}
              sx={filterFieldSx}
            />
            <TextField
              size="small"
              type="number"
              label="Max amount"
              value={amountMax}
              onChange={(event) => setAmountMax(event.target.value)}
              sx={filterFieldSx}
            />
            <Autocomplete
              freeSolo
              options={salesPersons}
              value={salesPerson}
              onInputChange={(_event, value) => setSalesPerson(value)}
              filterOptions={(options, state) => {
                const query = state.inputValue.trim().toLowerCase()
                if (!query) return options
                return options.filter((option) => option.toLowerCase().includes(query))
              }}
              renderInput={(params) => (
                <TextField {...params} size="small" label="Sales person" />
              )}
              sx={filterFieldSx}
            />
            <Button onClick={resetFilters} sx={{ alignSelf: 'center' }}>
              Clear
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {error && <Alert severity="error">{error}</Alert>}
      {notice && (
        <Alert severity="success" onClose={() => setNotice('')}>
          {notice}
        </Alert>
      )}

      <TableContainer sx={{ overflowX: 'auto', width: '100%' }}>
        <Table size="small" sx={{ minWidth: showSecondaryCols ? 1040 : 800 }}>
          <TableHead>
            <TableRow>
              <TableCell>Number</TableCell>
              <TableCell>Date</TableCell>
              <TableCell>Customer</TableCell>
              <TableCell>Sales person</TableCell>
              {showSecondaryCols && <TableCell>Template</TableCell>}
              <TableCell>Status</TableCell>
              <TableCell align="right">Grand total</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={showSecondaryCols ? 8 : 7}>
                  <Typography color="text.secondary">
                    {showBin
                      ? 'No deleted quotations to restore.'
                      : 'No quotations match these filters.'}
                  </Typography>
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <TableRow key={row.id} hover>
                <TableCell>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <span>{row.quotationNumber}</span>
                    {row.revisionNumber > 0 && (
                      <Chip size="small" label={`R${row.revisionNumber}`} />
                    )}
                  </Stack>
                </TableCell>
                <TableCell>{row.date.slice(0, 10)}</TableCell>
                <TableCell sx={wrapCellSx}>{row.customerName ?? '—'}</TableCell>
                <TableCell sx={wrapCellSx}>{salesPersonLabel(row)}</TableCell>
                {showSecondaryCols && <TableCell>{row.templateName ?? '—'}</TableCell>}
                <TableCell>
                  <TextField
                    select
                    size="small"
                    value={row.status}
                    onChange={(event) => {
                      void window.api.quotations
                        .setStatus(row.id, event.target.value as QuotationStatus)
                        .then(load)
                        .catch((err: unknown) =>
                          setError(err instanceof Error ? err.message : 'Status update failed')
                        )
                    }}
                    sx={{ minWidth: 120 }}
                  >
                    {QUOTATION_STATUSES.map((item) => (
                      <MenuItem key={item} value={item}>
                        {item}
                      </MenuItem>
                    ))}
                  </TextField>
                </TableCell>
                <TableCell align="right">{row.grandTotal.toFixed(2)}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  {showBin ? (
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<RestoreFromTrashOutlinedIcon fontSize="small" />}
                      onClick={() => {
                        void window.api.quotations
                          .restore(row.id)
                          .then(load)
                          .catch((err: unknown) =>
                            setError(err instanceof Error ? err.message : 'Restore failed')
                          )
                      }}
                    >
                      Restore
                    </Button>
                  ) : null}
                  {!showBin && (
                  <Fragment>
                  <IconButton
                    aria-label="Edit"
                    size="small"
                    onClick={() => navigate(`/quotations/${row.id}`)}
                  >
                    <EditOutlinedIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    aria-label="Preview"
                    size="small"
                    onClick={() => navigate(`/quotations/${row.id}/preview`)}
                  >
                    <VisibilityOutlinedIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    aria-label="Export PDF"
                    size="small"
                    onClick={() => {
                      void window.api.documents
                        .exportPdf(row.id)
                        .catch((err: unknown) =>
                          setError(err instanceof Error ? err.message : 'PDF export failed')
                        )
                    }}
                  >
                    <PictureAsPdfIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    aria-label="Export CSV"
                    size="small"
                    onClick={() => {
                      void window.api.documents
                        .exportCsv(row.id)
                        .catch((err: unknown) =>
                          setError(err instanceof Error ? err.message : 'CSV export failed')
                        )
                    }}
                  >
                    <FileDownloadOutlinedIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    aria-label="Print"
                    size="small"
                    onClick={() => {
                      void window.api.documents
                        .print(row.id)
                        .catch((err: unknown) =>
                          setError(err instanceof Error ? err.message : 'Print failed')
                        )
                    }}
                  >
                    <PrintIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    aria-label="Duplicate"
                    size="small"
                    onClick={() => {
                      void window.api.quotations
                        .duplicate(row.id)
                        .then((copy) => navigate(`/quotations/${copy.id}`))
                        .catch((err: unknown) =>
                          setError(err instanceof Error ? err.message : 'Duplicate failed')
                        )
                    }}
                  >
                    <ContentCopyIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    aria-label="Revise"
                    size="small"
                    onClick={() => {
                      void window.api.quotations
                        .revise(row.id)
                        .then((revision) => navigate(`/quotations/${revision.id}`))
                        .catch((err: unknown) =>
                          setError(err instanceof Error ? err.message : 'Revise failed')
                        )
                    }}
                  >
                    <HistoryIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    aria-label="Delete"
                    size="small"
                    onClick={() => {
                      if (!window.confirm('Move this quotation to the bin? You can restore it later.')) return
                      void window.api.quotations
                        .remove(row.id)
                        .then(load)
                        .catch((err: unknown) =>
                          setError(err instanceof Error ? err.message : 'Delete failed')
                        )
                    }}
                  >
                    <DeleteOutlinedIcon fontSize="small" />
                  </IconButton>
                  </Fragment>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </PageShell>
  )
}
