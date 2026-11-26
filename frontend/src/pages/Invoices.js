import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import {
    Box, Typography, Paper, Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, Button, Chip, IconButton, Dialog, DialogTitle,
    DialogContent, DialogActions, TextField, MenuItem, Select, FormControl,
    InputLabel, CircularProgress, AppBar, Toolbar, Tooltip,
    useMediaQuery, Stack, TablePagination, InputAdornment, Divider,
    Grid, Card, CardActionArea, CardContent, Checkbox, FormControlLabel, Radio, RadioGroup, FormLabel, Alert
} from '@mui/material';
import {
    ArrowBack, Search, Clear, CheckCircle, Delete,
    PictureAsPdf, Receipt, Refresh, Folder as FolderIcon, Tune as TuneIcon, Email as EmailIcon
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import { useNavigate, useLocation } from 'react-router-dom';

const API_URL = process.env.REACT_APP_API_URL || '/api';

const STATUS_COLORS = {
    unpaid: 'warning',
    paid: 'success',
    cancelled: 'default',
    pending: 'warning',
};

const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

function monthLabel(year, month) {
    return `${MONTH_NAMES[month - 1]} ${year}`;
}

function Invoices() {
    const navigate = useNavigate();
    const location = useLocation();
    const isMobile = useMediaQuery('(max-width:900px)');

    // ---- View mode ----
    // null → folder view
    // { year, month } → detail view for that month
    const [activeMonth, setActiveMonth] = useState(null);

    // ---- Folder view state ----
    const [months, setMonths] = useState([]);
    const [monthsLoading, setMonthsLoading] = useState(true);

    // ---- Detail view state ----
    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(false);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(25);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');

    // ---- Generate dialog ----
    const [bulkOpen, setBulkOpen] = useState(false);
    const [bulkRunning, setBulkRunning] = useState(false);
    const [bulkResult, setBulkResult] = useState(null);
    const [bulkTargetYear, setBulkTargetYear] = useState('');
    const [bulkTargetMonth, setBulkTargetMonth] = useState('');

    // ---- Delete month dialog ----
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteConfirmText, setDeleteConfirmText] = useState('');
    const [deleteBackup, setDeleteBackup] = useState(true);
    const [deleteRunning, setDeleteRunning] = useState(false);

    // ---- Payment dialog ----
    const [payDialogOpen, setPayDialogOpen] = useState(false);
    const [payInvoice, setPayInvoice] = useState(null);
    const [payMethod, setPayMethod] = useState('cash');
    const [payReference, setPayReference] = useState('');
    const [payNotes, setPayNotes] = useState('');
    const [payDate, setPayDate] = useState('');
    const [paySaving, setPaySaving] = useState(false);

    // ---- invoice Adjust dialog ----
    const [adjustOpen, setAdjustOpen] = useState(false);
    const [adjustInvoice, setAdjustInvoice] = useState(null);
    const [adjustMode, setAdjustMode] = useState('cut');   // 'cut' | 'add'
    const [adjustAmount, setAdjustAmount] = useState('');
    const [adjustReason, setAdjustReason] = useState('');
    const [adjustNotes, setAdjustNotes] = useState('');
    const [adjustRunning, setAdjustRunning] = useState(false);
    const [adjustResult, setAdjustResult] = useState(null);

    // ---- Bulk send invoices ----
    const [sendBulkOpen, setSendBulkOpen] = useState(false);
    const [sendBulkRunning, setSendBulkRunning] = useState(false);
    const [sendBulkResult, setSendBulkResult] = useState(null);
    const [sendBulkStatuses, setSendBulkStatuses] = useState(['unpaid']);

    // ---- Load months when in folder view ----
    useEffect(() => {
        if (activeMonth === null) {
            fetchMonths();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeMonth]);

    // ---- Load invoices when in detail view ----
    useEffect(() => {
        if (activeMonth !== null) {
            fetchInvoices();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeMonth, page, rowsPerPage, search, statusFilter]);

    // ---- Handle ?action=generate-bulk from TopNav ----
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        if (params.get('action') === 'generate-bulk') {
            openGenerateDialog();
            navigate('/invoices', { replace: true });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.search]);

    // ============================================================
    // FOLDER VIEW
    // ============================================================
    const fetchMonths = async () => {
        try {
            setMonthsLoading(true);
            const token = localStorage.getItem('token');
            const r = await axios.get(`${API_URL}/invoices/months`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setMonths(r.data.months || []);
        } catch (e) {
            console.error(e);
            if (e.response?.status === 401) {
                localStorage.removeItem('token');
                navigate('/login');
            } else {
                toast.error('Failed to load months');
            }
        } finally {
            setMonthsLoading(false);
        }
    };

    const openMonth = (year, month) => {
        setActiveMonth({ year, month });
        setPage(0);
        setSearch('');
        setStatusFilter('');
    };

    const closeMonth = () => {
        setActiveMonth(null);
        setInvoices([]);
        setTotal(0);
    };

    // ============================================================
    // DETAIL VIEW
    // ============================================================
    const fetchInvoices = async () => {
        if (activeMonth === null) return;
        try {
            setLoading(true);
            const token = localStorage.getItem('token');
            const r = await axios.get(`${API_URL}/invoices`, {
                params: {
                    page: page + 1,
                    per_page: rowsPerPage,
                    search: search || undefined,
                    status: statusFilter || undefined,
                    year: activeMonth.year,
                    month: activeMonth.month,
                },
                headers: { Authorization: `Bearer ${token}` },
            });
            setInvoices(r.data.invoices || []);
            setTotal(r.data.total || 0);
        } catch (e) {
            console.error(e);
            if (e.response?.status === 401) {
                localStorage.removeItem('token');
                navigate('/login');
            } else {
                toast.error('Failed to load invoices');
            }
        } finally {
            setLoading(false);
        }
    };

    // ============================================================
    // GENERATE DIALOG
    // ============================================================
    const openGenerateDialog = () => {
        const today = new Date();
        let y = today.getFullYear();
        let m = today.getMonth() + 1;
        if (today.getDate() >= 25) {
            if (m === 12) {
                y += 1;
                m = 1;
            } else {
                m += 1;
            }
        }
        setBulkTargetYear(y);
        setBulkTargetMonth(m);
        setBulkResult(null);
        setBulkOpen(true);
    };

    const handleBulkGenerate = async () => {
        if (!bulkTargetYear || !bulkTargetMonth) {
            toast.error('Select a billing month');
            return;
        }
        const label = monthLabel(Number(bulkTargetYear), Number(bulkTargetMonth));
        if (!window.confirm(
            `Generate monthly invoices for ${label}?\n\n` +
            `Existing invoices for that month will be skipped.`
        )) return;
        try {
            setBulkRunning(true);
            const token = localStorage.getItem('token');
            const r = await axios.post(
                `${API_URL}/invoices/generate-bulk`,
                { year: Number(bulkTargetYear), month: Number(bulkTargetMonth) },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            setBulkResult(r.data);
            toast.success(`Generated ${r.data.generated} invoice(s)`);
            fetchMonths();
        } catch (e) {
            toast.error(e.response?.data?.error || 'Bulk generation failed');
        } finally {
            setBulkRunning(false);
        }
    };

// send bulk invoices

    const handleSendBulkInvoices = async () => {
    if (!activeMonth) {
        toast.error('Open a month first');
        return;
    }
    if (sendBulkStatuses.length === 0) {
        toast.error('Select at least one status');
        return;
    }
    const label = monthLabel(activeMonth.year, activeMonth.month);
    const statusText = sendBulkStatuses.join(', ');
    if (!window.confirm(
        `Send invoices for ${label}?\n\n` +
        `Statuses: ${statusText}\n` +
        `Customers without an email on file will be skipped.`
    )) return;

    try {
        setSendBulkRunning(true);
        setSendBulkResult(null);
        const token = localStorage.getItem('token');
        const r = await axios.post(
            `${API_URL}/invoices/send-bulk`,
            {
                year: activeMonth.year,
                month: activeMonth.month,
                statuses: sendBulkStatuses,
            },
            {
                headers: { Authorization: `Bearer ${token}` },
                // Big months can take a while
                timeout: 10 * 60 * 1000,
            }
        );
        setSendBulkResult(r.data);
        if (r.data.sent > 0) {
            toast.success(`Sent ${r.data.sent} invoice(s)`);
        } else {
            toast.info('No invoices were sent — check the results');
        }
    } catch (e) {
        toast.error(e.response?.data?.error || 'Bulk send failed');
    } finally {
        setSendBulkRunning(false);
    }
};

const openSendBulkDialog = () => {
    setSendBulkResult(null);
    setSendBulkStatuses(['unpaid']);
    setSendBulkOpen(true);
};

    // Month options: 12 months back → 1 month forward
    const monthOptions = useMemo(() => {
        const out = [];
        const now = new Date();
        for (let i = 1; i >= -12; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
            out.push({
                year: d.getFullYear(),
                month: d.getMonth() + 1,
                label: monthLabel(d.getFullYear(), d.getMonth() + 1),
            });
        }
        return out;
    }, []);

    // ============================================================
    // DELETE MONTH
    // ============================================================
    const openDeleteDialog = (monthRow) => {
        setDeleteTarget(monthRow);
        setDeleteConfirmText('');
        setDeleteBackup(true);
        setDeleteOpen(true);
    };

    const handleDeleteMonth = async () => {
        if (!deleteTarget) return;
        const expected = monthLabel(deleteTarget.year, deleteTarget.month);
        if (deleteConfirmText.trim() !== expected) {
            toast.error('Type the month name exactly to confirm');
            return;
        }
        try {
            setDeleteRunning(true);
            const token = localStorage.getItem('token');
            const r = await axios.delete(
                `${API_URL}/invoices/month/${deleteTarget.year}/${deleteTarget.month}`,
                {
                    headers: { Authorization: `Bearer ${token}` },
                    data: { download_backup: deleteBackup },
                    responseType: deleteBackup ? 'blob' : 'json',
                }
            );

            if (deleteBackup) {
                const blob = new Blob([r.data], { type: 'application/zip' });
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `invoices-${deleteTarget.year}-${String(deleteTarget.month).padStart(2, '0')}-backup.zip`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                window.URL.revokeObjectURL(url);
                toast.success(`Backup downloaded. Month ${expected} deleted.`);
            } else {
                toast.success(`Deleted all invoices for ${expected}`);
            }

            setDeleteOpen(false);
            setDeleteTarget(null);
            fetchMonths();
        } catch (e) {
            toast.error(e.response?.data?.error || 'Delete failed');
        } finally {
            setDeleteRunning(false);
        }
    };

    // ============================================================
    // PAYMENT
    // ============================================================
    const openPayDialog = (inv) => {
        setPayInvoice(inv);
        setPayMethod('cash');
        setPayReference('');
        setPayNotes('');
        setPayDate(new Date().toISOString().slice(0, 10));
        setPayDialogOpen(true);
    };

    const handleMarkPaid = async () => {
        if (!payInvoice) return;
        try {
            setPaySaving(true);
            const token = localStorage.getItem('token');
            const r = await axios.post(
                `${API_URL}/invoices/${payInvoice.id}/mark-paid`,
                {
                    payment_method: payMethod,
                    payment_reference: payReference || null,
                    notes: payNotes || null,
                    paid_date: payDate || null,
                    update_customer_status: true,
                    push_to_router: true,
                    send_email: true,
                },
                { headers: { Authorization: `Bearer ${token}` } }
            );

            toast.success(`Invoice ${payInvoice.invoice_number} marked paid`);

            if (r.data.router_result && !r.data.router_result.success) {
                toast.warning(`Router: ${r.data.router_result.error || 'Enable failed'}`);
            } else if (r.data.router_result?.action) {
                toast.info(`Router: VLAN ${r.data.router_result.action}`);
            }

            if (r.data.email_result) {
                if (r.data.email_result.success) {
                    toast.success(`📧 Receipt emailed to ${payInvoice.customer_name}`);
                } else {
                    toast.warning(`📧 Email failed: ${r.data.email_result.error}`);
                }
            }

            setPayDialogOpen(false);
            setPayInvoice(null);
            fetchInvoices();

            if (r.data.invoice?.id) {
                await handleDownloadReceipt(r.data.invoice);
            }
        } catch (e) {
            toast.error(e.response?.data?.error || 'Failed to mark paid');
        } finally {
            setPaySaving(false);
        }
    };

    const openAdjustDialog = (inv) => {
    setAdjustInvoice(inv);
    setAdjustMode('cut');
    setAdjustAmount('');
    setAdjustReason('');
    setAdjustNotes('');
    setAdjustResult(null);
    setAdjustOpen(true);
};

const handleAdjustInvoice = async () => {
    if (!adjustInvoice) return;

    const raw = parseFloat(adjustAmount);
    if (!Number.isFinite(raw) || raw <= 0) {
        toast.error('Enter a positive amount');
        return;
    }
    const signed = adjustMode === 'cut' ? -raw : raw;

    const newTotal = Number(adjustInvoice.total_amount || 0) + signed;
    if (newTotal < 0) {
        toast.error('Adjustment would make the total negative');
        return;
    }
    if (!adjustReason.trim()) {
        toast.error('Enter a reason for the adjustment');
        return;
    }

    const wasPaid = adjustInvoice.status === 'paid';
    const confirmMsg =
        `Adjust invoice ${adjustInvoice.invoice_number}?\n\n` +
        `Current total: Nu. ${Number(adjustInvoice.total_amount || 0).toFixed(2)}\n` +
        `Adjustment:    ${signed > 0 ? '+' : ''}${signed.toFixed(2)}\n` +
        `New total:     Nu. ${newTotal.toFixed(2)}\n\n` +
        `This will REPLACE the existing invoice with a new one.\n` +
        (wasPaid
            ? `⚠️ This invoice was PAID. The replacement will be UNPAID — you must settle the difference manually.\n\n`
            : '') +
        `Continue?`;
    if (!window.confirm(confirmMsg)) return;

    try {
        setAdjustRunning(true);
        const token = localStorage.getItem('token');
        const r = await axios.post(
            `${API_URL}/invoices/${adjustInvoice.id}/adjust`,
            {
                adjustment_amount: signed,
                reason: adjustReason.trim(),
                notes: adjustNotes.trim() || null,
            },
            { headers: { Authorization: `Bearer ${token}` } }
        );

        setAdjustResult(r.data);
        toast.success(
            `Invoice replaced → ${r.data.new_invoice.invoice_number}`
        );
        fetchInvoices();
        fetchMonths();
    } catch (e) {
        toast.error(e.response?.data?.error || 'Adjustment failed');
    } finally {
        setAdjustRunning(false);
    }
};

    // ============================================================
    // SINGLE DELETE / PDF / RECEIPT
    // ============================================================
    const handleDeleteInvoice = async (inv) => {
        if (!window.confirm(`Delete invoice ${inv.invoice_number}?`)) return;
        try {
            const token = localStorage.getItem('token');
            await axios.delete(`${API_URL}/invoices/${inv.id}`,
                { headers: { Authorization: `Bearer ${token}` } });
            toast.success('Invoice deleted');
            fetchInvoices();
        } catch (e) {
            toast.error(e.response?.data?.error || 'Failed');
        }
    };

    const handleDownloadPdf = async (inv) => {
        try {
            const token = localStorage.getItem('token');
            const r = await axios.get(`${API_URL}/invoices/${inv.id}/pdf`, {
                headers: { Authorization: `Bearer ${token}` },
                responseType: 'blob',
            });
            const url = window.URL.createObjectURL(new Blob([r.data]));
            const a = document.createElement('a');
            a.href = url;
            a.download = `${inv.invoice_number}.pdf`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
        } catch (e) {
            toast.error('Failed to download PDF');
        }
    };

    const handleDownloadReceipt = async (inv) => {
        try {
            const token = localStorage.getItem('token');
            const r = await axios.get(`${API_URL}/invoices/${inv.id}/receipt`, {
                headers: { Authorization: `Bearer ${token}` },
                responseType: 'blob',
            });
            const url = window.URL.createObjectURL(new Blob([r.data]));
            const a = document.createElement('a');
            a.href = url;
            a.download = `${inv.receipt_number || inv.invoice_number}.pdf`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
        } catch (e) {
            toast.error('Failed to download receipt');
        }
    };

    const getStatusChip = (status) => (
        <Chip size="small" label={(status || '').toUpperCase()}
            color={STATUS_COLORS[status] || 'default'}
            sx={{ fontWeight: 600, fontSize: '0.7rem' }} />
    );

    const fmtMoney = (n) => Number(n || 0).toLocaleString(undefined, {
        minimumFractionDigits: 2, maximumFractionDigits: 2
    });

    // ============================================================
    // FOLDER VIEW RENDER
    // ============================================================
    const renderFolderView = () => (
        <Box sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
            <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
                Monthly Archives
            </Typography>
            <Typography variant="body2" color="textSecondary" sx={{ mb: 3 }}>
                Click a folder to view that month's invoices.
            </Typography>

            {monthsLoading ? (
                <Box sx={{ textAlign: 'center', py: 8 }}><CircularProgress /></Box>
            ) : months.length === 0 ? (
                <Paper sx={{ p: 5, textAlign: 'center', borderRadius: 3 }}>
                    <FolderIcon sx={{ fontSize: 60, color: '#ccc', mb: 2 }} />
                    <Typography color="textSecondary" gutterBottom>
                        No invoices yet
                    </Typography>
                    <Button variant="contained" startIcon={<Receipt />}
                        onClick={openGenerateDialog}
                        sx={{ mt: 2, borderRadius: 2, textTransform: 'none' }}>
                        Generate Monthly Invoices
                    </Button>
                </Paper>
            ) : (
                <Grid container spacing={2}>
                    {months.map((m) => (
                        <Grid item xs={12} sm={6} md={4} lg={3} key={`${m.year}-${m.month}`}>
                            <Card sx={{
                                borderRadius: 3,
                                transition: 'all 0.2s',
                                '&:hover': { transform: 'translateY(-3px)', boxShadow: 6 },
                            }}>
                                <CardActionArea onClick={() => openMonth(m.year, m.month)}>
                                    <CardContent>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
                                            <FolderIcon sx={{ fontSize: 40, color: '#1976d2' }} />
                                            <Box>
                                                <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                                                    {m.label}
                                                </Typography>
                                                <Typography variant="caption" color="textSecondary">
                                                    {m.total} invoice{m.total !== 1 ? 's' : ''}
                                                </Typography>
                                            </Box>
                                        </Box>
                                        <Typography variant="h6" sx={{ color: '#0d5e2a', mb: 1 }}>
                                            Nu. {fmtMoney(m.total_amount)}
                                        </Typography>
                                        <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                                            {m.paid > 0 && (
                                                <Chip size="small" color="success" label={`${m.paid} paid`} />
                                            )}
                                            {(m.unpaid + m.pending) > 0 && (
                                                <Chip size="small" color="warning" label={`${m.unpaid + m.pending} due`} />
                                            )}
                                        </Box>
                                    </CardContent>
                                </CardActionArea>
                                <Box sx={{
                                    borderTop: '1px solid #eee',
                                    px: 2, py: 1,
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center'
                                }}>
                                    <Button size="small"
                                        onClick={() => openMonth(m.year, m.month)}
                                        sx={{ textTransform: 'none' }}>
                                        Open
                                    </Button>
                                    <Tooltip title="Delete entire month">
                                        <IconButton size="small" color="error"
                                            onClick={(e) => { e.stopPropagation(); openDeleteDialog(m); }}>
                                            <Delete fontSize="small" />
                                        </IconButton>
                                    </Tooltip>
                                </Box>
                            </Card>
                        </Grid>
                    ))}
                </Grid>
            )}
        </Box>
    );

    // ============================================================
    // DETAIL VIEW RENDER
    // ============================================================
    const renderDetailView = () => (
        <Box sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 2, gap: 2, flexWrap: 'wrap' }}>
                <Button startIcon={<ArrowBack />} onClick={closeMonth}
                    sx={{ textTransform: 'none' }}>
                    Back
                </Button>
                <Typography variant="h5" sx={{ fontWeight: 700, flexGrow: 1 }}>
                    {monthLabel(activeMonth.year, activeMonth.month)}
                </Typography>

                <Button
                    startIcon={<EmailIcon />}
                    variant="contained"
                    color="primary"
                    onClick={openSendBulkDialog}
                    sx={{ textTransform: 'none', borderRadius: 2 }}
                >
                    Send Invoices
                </Button>
                <Button startIcon={<Delete />} color="error" variant="outlined"
                    onClick={() => openDeleteDialog({
                        year: activeMonth.year,
                        month: activeMonth.month,
                        total: total,
                        label: monthLabel(activeMonth.year, activeMonth.month),
                    })}
                    sx={{ textTransform: 'none' }}>
                    Delete Month
                </Button>
            </Box>

            <Paper sx={{ mb: 2, p: 2, borderRadius: 3 }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                    <TextField
                        placeholder="Search by invoice #, customer name or VLAN..."
                        value={search}
                        onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                        size="small"
                        fullWidth
                        InputProps={{
                            startAdornment: (
                                <InputAdornment position="start"><Search fontSize="small" /></InputAdornment>
                            ),
                            endAdornment: search && (
                                <InputAdornment position="end">
                                    <IconButton size="small" onClick={() => { setSearch(''); setPage(0); }}>
                                        <Clear fontSize="small" />
                                    </IconButton>
                                </InputAdornment>
                            ),
                            sx: { borderRadius: 2, bgcolor: '#fff' }
                        }}
                    />
                    <FormControl size="small" sx={{ minWidth: 160 }}>
                        <InputLabel>Status</InputLabel>
                        <Select value={statusFilter} label="Status"
                            onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}>
                            <MenuItem value="">All</MenuItem>
                            <MenuItem value="unpaid">Unpaid</MenuItem>
                            <MenuItem value="paid">Paid</MenuItem>
                            <MenuItem value="cancelled">Cancelled</MenuItem>
                        </Select>
                    </FormControl>
                </Stack>
            </Paper>

            {isMobile ? (
                <Stack spacing={1.5}>
                    {loading ? (
                        <Box sx={{ textAlign: 'center', py: 6 }}><CircularProgress /></Box>
                    ) : invoices.length === 0 ? (
                        <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
                            <Typography color="textSecondary">No invoices found</Typography>
                        </Paper>
                    ) : invoices.map((inv) => (
                        <Paper key={inv.id} sx={{ p: 2, borderRadius: 2, border: '1px solid #eaeef2' }}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                <Box sx={{ minWidth: 0, flex: 1 }}>
                                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }} noWrap>
                                        {inv.customer_name || inv.customer_vlan}
                                    </Typography>
                                    <Typography variant="caption" color="textSecondary"
                                        sx={{ fontFamily: 'monospace', fontSize: '0.7rem' }}>
                                        {inv.invoice_number}
                                    </Typography>
                                </Box>
                                {getStatusChip(inv.status)}
                            </Box>
                            <Typography variant="body2" sx={{ mb: 0.5 }}>
                                Total: <strong>Nu. {fmtMoney(inv.total_amount)}</strong>
                            </Typography>
                            <Typography variant="caption" color="textSecondary" sx={{ display: 'block', mb: 1.5 }}>
                                Issued {inv.issued_date} · Due {inv.due_date}
                            </Typography>
                            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                                <Button size="small" variant="outlined" startIcon={<PictureAsPdf />}
                                    onClick={() => handleDownloadPdf(inv)}
                                    sx={{ borderRadius: 2, textTransform: 'none', fontSize: '0.75rem', flexGrow: 1 }}>
                                    PDF
                                </Button>
                                {inv.status === 'paid' && (
                                    <Button size="small" variant="outlined" color="success" startIcon={<Receipt />}
                                        onClick={() => handleDownloadReceipt(inv)}
                                        sx={{ borderRadius: 2, textTransform: 'none', fontSize: '0.75rem', flexGrow: 1 }}>
                                        Receipt
                                    </Button>
                                )}
                                {inv.status !== 'paid' && (
                                    <Button size="small" variant="outlined" color="success" startIcon={<CheckCircle />}
                                        onClick={() => openPayDialog(inv)}
                                        sx={{ borderRadius: 2, textTransform: 'none', fontSize: '0.75rem', flexGrow: 1 }}>
                                        Paid
                                    </Button>
                                )}

                                <Button size="small" variant="outlined" color="warning" startIcon={<TuneIcon />}
                                    onClick={() => openAdjustDialog(inv)}
                                    sx={{ borderRadius: 2, textTransform: 'none', fontSize: '0.75rem', flexGrow: 1 }}>
                                    Adjust
                                </Button>

                                <IconButton size="small" color="error" onClick={() => handleDeleteInvoice(inv)}>
                                    <Delete fontSize="small" />
                                </IconButton>
                            </Stack>
                        </Paper>
                    ))}
                    <Paper sx={{ mt: 2, borderRadius: 3, overflow: 'hidden' }}>
                        <TablePagination component="div" count={total} page={page}
                            onPageChange={(e, p) => setPage(p)}
                            rowsPerPage={rowsPerPage}
                            onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
                            rowsPerPageOptions={[10, 25, 50, 100]}
                            sx={{ '.MuiTablePagination-toolbar': { flexWrap: 'wrap' } }} />
                    </Paper>
                </Stack>
            ) : (
                <Paper sx={{ borderRadius: 3, overflow: 'hidden', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
                    <TableContainer>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Invoice #</TableCell>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Customer</TableCell>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Type</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Total</TableCell>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Status</TableCell>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Issued</TableCell>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Due</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Actions</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {loading ? (
                                    <TableRow><TableCell colSpan={8} align="center" sx={{ py: 4 }}><CircularProgress /></TableCell></TableRow>
                                ) : invoices.length === 0 ? (
                                    <TableRow><TableCell colSpan={8} align="center" sx={{ py: 4 }}><Typography color="textSecondary">No invoices found</Typography></TableCell></TableRow>
                                ) : invoices.map((inv) => (
                                    <TableRow key={inv.id} hover>
                                        <TableCell><Chip size="small" variant="outlined" label={inv.invoice_number}
                                            sx={{ fontFamily: 'monospace', fontSize: '0.7rem' }} /></TableCell>
                                        <TableCell>
                                            <Typography variant="body2" sx={{ fontWeight: 500 }}>{inv.customer_name}</Typography>
                                            <Typography variant="caption" color="textSecondary">{inv.customer_vlan}</Typography>
                                        </TableCell>
                                        <TableCell><Chip size="small" label={inv.bill_type}
                                            color={inv.bill_type === 'installation' ? 'secondary' : 'default'} /></TableCell>
                                        <TableCell align="right" sx={{ fontFamily: 'monospace', fontWeight: 500 }}>
                                            {fmtMoney(inv.total_amount)}
                                        </TableCell>
                                        <TableCell>{getStatusChip(inv.status)}</TableCell>
                                        <TableCell>{inv.issued_date}</TableCell>
                                        <TableCell>{inv.due_date}</TableCell>
                                        <TableCell align="right">
                                            <Tooltip title="Download PDF">
                                                <IconButton size="small" onClick={() => handleDownloadPdf(inv)}>
                                                    <PictureAsPdf fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                            {inv.status === 'paid' && (
                                                <Tooltip title="Download Receipt">
                                                    <IconButton size="small" color="success" onClick={() => handleDownloadReceipt(inv)}>
                                                        <Receipt fontSize="small" />
                                                    </IconButton>
                                                </Tooltip>
                                            )}
                                            {inv.status !== 'paid' && (
                                                <Tooltip title="Mark paid">
                                                    <IconButton size="small" color="success" onClick={() => openPayDialog(inv)}>
                                                        <CheckCircle fontSize="small" />
                                                    </IconButton>
                                                </Tooltip>
                                            )}
                                            
                                            <Tooltip title="Adjust amount">
                                                <IconButton size="small" color="warning" onClick={() => openAdjustDialog(inv)}>
                                                    <TuneIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>

                                            <Tooltip title="Delete">
                                                <IconButton size="small" color="error" onClick={() => handleDeleteInvoice(inv)}>
                                                    <Delete fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                    <TablePagination rowsPerPageOptions={[10, 25, 50, 100]} component="div"
                        count={total} rowsPerPage={rowsPerPage} page={page}
                        onPageChange={(e, p) => setPage(p)}
                        onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }} />
                </Paper>
            )}
        </Box>
    );

    // ============================================================
    // MAIN RETURN
    // ============================================================
    return (
        <Box sx={{ minHeight: '100vh', bgcolor: '#f5f7fa' }}>
            <AppBar position="static" elevation={0}
                sx={{
                    background: 'linear-gradient(90deg, #1565c0 0%, #1976d2 100%)',
                    boxShadow: '0 2px 12px rgba(21, 101, 192, 0.25)'
                }}>
                <Toolbar sx={{ gap: 1 }}>
                    <IconButton color="inherit" edge="start"
                        onClick={() => activeMonth ? closeMonth() : navigate('/')}>
                        <ArrowBack />
                    </IconButton>
                    <Typography variant="h6"
                        sx={{ flexGrow: 1, fontWeight: 600, fontSize: { xs: '1rem', md: '1.25rem' } }}>
                        {activeMonth ? monthLabel(activeMonth.year, activeMonth.month) : 'Invoices'}
                    </Typography>
                    <Button color="inherit" startIcon={<Receipt />}
                        onClick={openGenerateDialog}
                        sx={{ borderRadius: 2, textTransform: 'none' }}>
                        {isMobile ? 'Generate' : 'Generate Monthly'}
                    </Button>
                    
                </Toolbar>
            </AppBar>

            {activeMonth === null ? renderFolderView() : renderDetailView()}

            {/* ============ Generate dialog ============ */}
            <Dialog open={bulkOpen} onClose={() => setBulkOpen(false)} maxWidth="sm" fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}>
                <DialogTitle sx={{ fontWeight: 600 }}>Generate Monthly Invoices</DialogTitle>
                <DialogContent dividers>
                    <Stack spacing={2}>
                        <FormControl fullWidth>
                            <InputLabel>Billing Month</InputLabel>
                            <Select
                                value={`${bulkTargetYear}-${bulkTargetMonth}`}
                                label="Billing Month"
                                onChange={(e) => {
                                    const [y, m] = e.target.value.split('-');
                                    setBulkTargetYear(Number(y));
                                    setBulkTargetMonth(Number(m));
                                }}
                            >
                                {monthOptions.map((opt) => (
                                    <MenuItem key={`${opt.year}-${opt.month}`} value={`${opt.year}-${opt.month}`}>
                                        {opt.label}
                                    </MenuItem>
                                ))}
                            </Select>
                        </FormControl>

                        <Alert severity="info" sx={{ borderRadius: 2 }}>
                            Default is the <strong>next month</strong> if today is on or after the 25th
                            (new cycle opens), otherwise the <strong>current month</strong>.
                            Pick any past month to backfill.
                        </Alert>

                        <Typography variant="body2" color="textSecondary">
                            <strong>Skipped automatically:</strong>
                            <br />• Customers already invoiced for this month
                            <br />• Customers without a linked package
                        </Typography>

                        {bulkResult && (
                            <Box sx={{ p: 2, bgcolor: '#f5f7fa', borderRadius: 2 }}>
                                <Typography variant="subtitle2" gutterBottom>Last run result</Typography>
                                {bulkResult.target_year && bulkResult.target_month && (
                                    <Typography variant="body2">
                                        Billing month: <strong>{monthLabel(bulkResult.target_year, bulkResult.target_month)}</strong>
                                    </Typography>
                                )}
                                <Typography variant="body2">Generated: <strong>{bulkResult.generated}</strong></Typography>
                                <Typography variant="body2">Skipped (already existed): <strong>{bulkResult.skipped_existing}</strong></Typography>
                                <Typography variant="body2">Errors: <strong>{bulkResult.error_count}</strong></Typography>
                                {bulkResult.errors_sample?.length > 0 && (
                                    <>
                                        <Divider sx={{ my: 1 }} />
                                        <Typography variant="caption" color="textSecondary">First few errors:</Typography>
                                        <Box component="ul" sx={{ mt: 0.5, pl: 2 }}>
                                            {bulkResult.errors_sample.slice(0, 5).map((err, i) => (
                                                <li key={i}><Typography variant="caption">
                                                    {err.customer_name}: {err.error}
                                                </Typography></li>
                                            ))}
                                        </Box>
                                    </>
                                )}
                            </Box>
                        )}
                    </Stack>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setBulkOpen(false)} disabled={bulkRunning}
                        sx={{ textTransform: 'none' }}>Close</Button>
                    <Button variant="contained" onClick={handleBulkGenerate} disabled={bulkRunning}
                        startIcon={bulkRunning ? <CircularProgress size={16} color="inherit" /> : <Refresh />}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}>
                        {bulkRunning ? 'Generating...' : 'Generate Now'}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ============ Delete month dialog ============ */}
            <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)} maxWidth="sm" fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}>
                <DialogTitle sx={{ fontWeight: 600, color: 'error.main' }}>
                    Delete Month — {deleteTarget ? monthLabel(deleteTarget.year, deleteTarget.month) : ''}
                </DialogTitle>
                <DialogContent dividers>
                    <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
                            This action is permanent and cannot be undone.
                        </Typography>
                        <Typography variant="body2">
                            All <strong>{deleteTarget?.total || 0}</strong> invoice(s) in this month will be
                            <strong> permanently deleted</strong> from the database.
                        </Typography>
                    </Alert>

                    <FormControlLabel
                        control={
                            <Checkbox
                                checked={deleteBackup}
                                onChange={(e) => setDeleteBackup(e.target.checked)}
                            />
                        }
                        label={
                            <Box>
                                <Typography variant="body2">
                                    Download a backup ZIP before deleting
                                </Typography>
                                <Typography variant="caption" color="textSecondary">
                                    Contains all invoice PDFs + a summary CSV
                                </Typography>
                            </Box>
                        }
                        sx={{ mb: 2 }}
                    />

                    <Divider sx={{ my: 2 }} />

                    <Typography variant="body2" gutterBottom>
                        Type <strong>{deleteTarget ? monthLabel(deleteTarget.year, deleteTarget.month) : ''}</strong> to confirm:
                    </Typography>
                    <TextField
                        fullWidth
                        size="small"
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder={deleteTarget ? monthLabel(deleteTarget.year, deleteTarget.month) : ''}
                        autoFocus
                    />
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setDeleteOpen(false)} disabled={deleteRunning}
                        sx={{ textTransform: 'none' }}>Cancel</Button>
                    <Button
                        variant="contained"
                        color="error"
                        onClick={handleDeleteMonth}
                        disabled={
                            deleteRunning ||
                            !deleteTarget ||
                            deleteConfirmText.trim() !== monthLabel(deleteTarget.year, deleteTarget.month)
                        }
                        startIcon={deleteRunning ? <CircularProgress size={16} color="inherit" /> : <Delete />}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                    >
                        {deleteRunning ? 'Deleting...' : 'Delete Forever'}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ============ Mark Paid dialog ============ */}
            <Dialog
                open={payDialogOpen}
                onClose={() => setPayDialogOpen(false)}
                maxWidth="sm"
                fullWidth
                fullScreen={isMobile}
                PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 600 }}>Mark Invoice as Paid</DialogTitle>
                <DialogContent dividers>
                    <Stack spacing={2} sx={{ mt: 1 }}>
                        <Box sx={{ p: 2, bgcolor: '#f5f7fa', borderRadius: 2 }}>
                            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                                {payInvoice?.invoice_number}
                            </Typography>
                            <Typography variant="body2" color="textSecondary">
                                {payInvoice?.customer_name} · {payInvoice?.customer_vlan}
                            </Typography>
                            <Typography variant="h6" sx={{ mt: 1, color: '#0d5e2a', fontWeight: 700 }}>
                                Nu. {Number(payInvoice?.total_amount || 0).toFixed(2)}
                            </Typography>
                        </Box>

                        <FormControl fullWidth>
                            <InputLabel>Payment Method</InputLabel>
                            <Select value={payMethod} label="Payment Method"
                                onChange={(e) => setPayMethod(e.target.value)}>
                                <MenuItem value="cash">Cash</MenuItem>
                                <MenuItem value="bank">Bank Transfer</MenuItem>
                                <MenuItem value="online">Online (QR / mBoB)</MenuItem>
                            </Select>
                        </FormControl>

                        <TextField label="Payment Reference (optional)" fullWidth
                            value={payReference} onChange={(e) => setPayReference(e.target.value)}
                            placeholder="e.g. txn ID from your bank app" />

                        <TextField label="Paid Date" type="date" fullWidth
                            value={payDate} onChange={(e) => setPayDate(e.target.value)}
                            InputLabelProps={{ shrink: true }} />

                        <TextField label="Notes (optional)" fullWidth multiline rows={2}
                            value={payNotes} onChange={(e) => setPayNotes(e.target.value)} />
                    </Stack>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setPayDialogOpen(false)} disabled={paySaving}
                        sx={{ textTransform: 'none' }}>Cancel</Button>
                    <Button variant="contained" color="success" onClick={handleMarkPaid} disabled={paySaving}
                        startIcon={paySaving ? <CircularProgress size={16} color="inherit" /> : <CheckCircle />}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}>
                        {paySaving ? 'Saving...' : 'Mark as Paid'}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ============ Send Invoices (bulk email) dialog ============ */}
            <Dialog
                open={sendBulkOpen}
                onClose={() => !sendBulkRunning && setSendBulkOpen(false)}
                maxWidth="md"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 600 }}>
                    Email Invoices — {activeMonth ? monthLabel(activeMonth.year, activeMonth.month) : ''}
                </DialogTitle>
                <DialogContent dividers>
                    {!sendBulkResult ? (
                        <Stack spacing={2} sx={{ mt: 1 }}>
                            <Alert severity="info" sx={{ borderRadius: 2 }}>
                                Sends the invoice PDF to each customer's email address on file.
                                Customers without an email are skipped.
                            </Alert>

                            <FormControl fullWidth>
                                <InputLabel>Which invoices to send</InputLabel>
                                <Select
                                    multiple
                                    value={sendBulkStatuses}
                                    label="Which invoices to send"
                                    onChange={(e) => setSendBulkStatuses(e.target.value)}
                                    renderValue={(selected) => selected.join(', ')}
                                >
                                    <MenuItem value="unpaid">Unpaid</MenuItem>
                                    <MenuItem value="pending">Pending</MenuItem>
                                    <MenuItem value="paid">Paid (use with care)</MenuItem>
                                    <MenuItem value="cancelled">Cancelled</MenuItem>
                                </Select>
                            </FormControl>

                            <Typography variant="body2" color="textSecondary">
                                A separate email is sent to each customer. This may take a minute or two
                                for large months — don't close the tab while it runs.
                            </Typography>
                        </Stack>
                    ) : (
                        <Box>
                            <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
                                <Chip color="success" label={`Sent: ${sendBulkResult.sent}`} />
                                <Chip color="error" label={`Failed: ${sendBulkResult.failed}`} />
                                <Chip color="default" label={`Skipped: ${sendBulkResult.skipped}`} />
                                <Chip variant="outlined" label={`Total: ${sendBulkResult.total}`} />
                            </Stack>

                            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 400 }}>
                                <Table size="small" stickyHeader>
                                    <TableHead>
                                        <TableRow>
                                            <TableCell sx={{ fontWeight: 700 }}>Invoice #</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Customer</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Email</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Result</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Reason</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {sendBulkResult.results.map((row) => (
                                            <TableRow key={row.invoice_id}>
                                                <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>
                                                    {row.invoice_number}
                                                </TableCell>
                                                <TableCell>
                                                    <Typography variant="body2">
                                                        {row.customer_name || '—'}
                                                    </Typography>
                                                    <Typography variant="caption" color="textSecondary">
                                                        {row.customer_vlan}
                                                    </Typography>
                                                </TableCell>
                                                <TableCell sx={{ fontSize: '0.75rem' }}>
                                                    {row.email || <em style={{ color: '#999' }}>none</em>}
                                                </TableCell>
                                                <TableCell>
                                                    {row.result === 'sent' && <Chip size="small" color="success" label="Sent" />}
                                                    {row.result === 'failed' && <Chip size="small" color="error" label="Failed" />}
                                                    {row.result === 'skipped' && <Chip size="small" color="default" label="Skipped" />}
                                                </TableCell>
                                                <TableCell sx={{ fontSize: '0.75rem', color: '#777' }}>
                                                    {row.reason || '—'}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        </Box>
                    )}
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button
                        onClick={() => setSendBulkOpen(false)}
                        disabled={sendBulkRunning}
                        sx={{ textTransform: 'none' }}
                    >
                        {sendBulkResult ? 'Close' : 'Cancel'}
                    </Button>
                    {!sendBulkResult && (
                        <Button
                            variant="contained"
                            onClick={handleSendBulkInvoices}
                            disabled={sendBulkRunning || sendBulkStatuses.length === 0}
                            startIcon={sendBulkRunning ? <CircularProgress size={16} color="inherit" /> : <EmailIcon />}
                            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                        >
                            {sendBulkRunning ? 'Sending...' : 'Send Now'}
                        </Button>
                    )}
                    {sendBulkResult && (
                        <Button
                            variant="outlined"
                            onClick={() => { setSendBulkResult(null); }}
                            sx={{ borderRadius: 2, textTransform: 'none' }}
                        >
                            Send Another Batch
                        </Button>
                    )}
                </DialogActions>
            </Dialog>
            
            {/* ============ Adjust invoice dialog ============ */}
            <Dialog
                open={adjustOpen}
                onClose={() => !adjustRunning && setAdjustOpen(false)}
                maxWidth="sm"
                fullWidth
                fullScreen={isMobile}
                PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 600 }}>
                    Adjust Invoice — {adjustInvoice?.invoice_number}
                </DialogTitle>
                <DialogContent dividers>
                    {!adjustResult ? (
                        <Stack spacing={2} sx={{ mt: 1 }}>
                            <Box sx={{ p: 2, bgcolor: '#f5f7fa', borderRadius: 2 }}>
                                <Typography variant="subtitle2" color="textSecondary" gutterBottom>
                                    Current invoice
                                </Typography>
                                <Typography variant="body2">
                                    Customer: <strong>{adjustInvoice?.customer_name}</strong>{' '}
                                    ({adjustInvoice?.customer_vlan})
                                </Typography>
                                <Typography variant="body2">
                                    Month: <strong>
                                        {activeMonth ? monthLabel(activeMonth.year, activeMonth.month) : ''}
                                    </strong>
                                </Typography>
                                <Typography variant="body2">
                                    Bandwidth: <strong>{adjustInvoice?.bandwidth_snapshot}</strong>
                                </Typography>
                                <Typography variant="body2">
                                    Monthly: <strong>Nu. {fmtMoney(adjustInvoice?.monthly_charge)}</strong>
                                </Typography>
                                <Typography variant="body2">
                                    Installation: <strong>Nu. {fmtMoney(adjustInvoice?.installation_fee)}</strong>
                                </Typography>
                                <Typography variant="body2">
                                    Other charges: <strong>Nu. {fmtMoney(adjustInvoice?.other_charges)}</strong>
                                </Typography>
                                <Typography variant="body2">
                                    GST: <strong>Nu. {fmtMoney(adjustInvoice?.gst_amount)}</strong>
                                </Typography>
                                <Divider sx={{ my: 1 }} />
                                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                                    Total: Nu. {fmtMoney(adjustInvoice?.total_amount)}
                                </Typography>
                                <Typography variant="caption" color="textSecondary">
                                    Status: {adjustInvoice?.status?.toUpperCase()}
                                </Typography>
                            </Box>

                            {adjustInvoice?.status === 'paid' && (
                                <Alert severity="warning" sx={{ borderRadius: 2 }}>
                                    This invoice is already <strong>paid</strong>. The replacement will be
                                    issued as <strong>unpaid</strong> — you'll need to settle the difference
                                    manually with the customer.
                                </Alert>
                            )}

                            <FormControl>
                                <FormLabel sx={{ mb: 1, fontSize: '0.85rem', fontWeight: 600 }}>
                                    Adjustment type
                                </FormLabel>
                                <RadioGroup
                                    row
                                    value={adjustMode}
                                    onChange={(e) => setAdjustMode(e.target.value)}
                                >
                                    <FormControlLabel value="cut" control={<Radio color="warning" />} label="Cut (reduce)" />
                                    <FormControlLabel value="add" control={<Radio color="success" />} label="Add (increase)" />
                                </RadioGroup>
                            </FormControl>

                            <TextField
                                label="Amount (Nu.) *"
                                type="number"
                                fullWidth
                                value={adjustAmount}
                                onChange={(e) => setAdjustAmount(e.target.value)}
                                InputProps={{
                                    startAdornment: <InputAdornment position="start">Nu.</InputAdornment>,
                                }}
                                helperText="Enter a positive amount. It will be signed based on the type above."
                            />

                            {adjustAmount && Number(adjustAmount) > 0 && (
                                <Box sx={{ p: 1.5, bgcolor: '#eef2f7', borderRadius: 2 }}>
                                    <Typography variant="body2">
                                        New total:{' '}
                                        <strong>
                                            Nu.{' '}
                                            {fmtMoney(
                                                Number(adjustInvoice?.total_amount || 0) +
                                                (adjustMode === 'cut' ? -1 : 1) * Number(adjustAmount)
                                            )}
                                        </strong>
                                    </Typography>
                                </Box>
                            )}

                            <TextField
                                label="Reason *"
                                fullWidth
                                value={adjustReason}
                                onChange={(e) => setAdjustReason(e.target.value)}
                                placeholder='e.g. "Prorated for 12 days of service" or "Goodwill discount"'
                                helperText="Shown on the replacement invoice as the adjustment reason."
                            />

                            <TextField
                                label="Internal note (optional)"
                                fullWidth
                                multiline
                                rows={2}
                                value={adjustNotes}
                                onChange={(e) => setAdjustNotes(e.target.value)}
                            />

                            <Alert severity="info" sx={{ borderRadius: 2 }}>
                                The existing invoice will be <strong>soft-deleted</strong> and a new invoice
                                with the adjusted total will be created. The old invoice number disappears
                                from the list; the new invoice keeps the same month, customer, due date,
                                and bandwidth.
                            </Alert>
                        </Stack>
                    ) : (
                        <Stack spacing={2} sx={{ mt: 1 }}>
                            <Alert severity="success" sx={{ borderRadius: 2 }}>
                                Invoice replaced successfully.
                            </Alert>
                            <Box sx={{ p: 2, bgcolor: '#f5f7fa', borderRadius: 2 }}>
                                <Typography variant="body2">
                                    Old invoice: <strong>{adjustResult.old_invoice.invoice_number}</strong>{' '}
                                    (soft-deleted)
                                </Typography>
                                <Typography variant="body2">
                                    New invoice: <strong>{adjustResult.new_invoice.invoice_number}</strong>
                                </Typography>
                                <Typography variant="body2">
                                    Adjustment:{' '}
                                    <strong>
                                        {adjustResult.adjustment_amount > 0 ? '+' : ''}
                                        {fmtMoney(adjustResult.adjustment_amount)}
                                    </strong>
                                </Typography>
                                <Typography variant="body2">
                                    New total:{' '}
                                    <strong>Nu. {fmtMoney(adjustResult.new_invoice.total_amount)}</strong>
                                </Typography>
                            </Box>
                        </Stack>
                    )}
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button
                        onClick={() => setAdjustOpen(false)}
                        disabled={adjustRunning}
                        sx={{ textTransform: 'none' }}
                    >
                        {adjustResult ? 'Close' : 'Cancel'}
                    </Button>
                    {!adjustResult && (
                        <Button
                            variant="contained"
                            color="warning"
                            onClick={handleAdjustInvoice}
                            disabled={
                                adjustRunning ||
                                !adjustAmount ||
                                Number(adjustAmount) <= 0 ||
                                !adjustReason.trim()
                            }
                            startIcon={
                                adjustRunning
                                    ? <CircularProgress size={16} color="inherit" />
                                    : <TuneIcon />
                            }
                            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                        >
                            {adjustRunning ? 'Applying...' : 'Apply & Replace'}
                        </Button>
                    )}
                    {adjustResult && (
                        <Button
                            variant="outlined"
                            color="success"
                            startIcon={<PictureAsPdf />}
                            onClick={() => handleDownloadPdf(adjustResult.new_invoice)}
                            sx={{ borderRadius: 2, textTransform: 'none' }}
                        >
                            Download New PDF
                        </Button>
                    )}
                </DialogActions>
            </Dialog>

        </Box>
    );
}

export default Invoices;