import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
    Box, Typography, Paper, Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, TablePagination, TextField, Button, Chip,
    IconButton, Dialog, DialogTitle, DialogContent, DialogActions,
    MenuItem, CircularProgress, AppBar, Toolbar, Grid, Divider,
    Tooltip, InputAdornment, Stack, useMediaQuery,
    FormControl, InputLabel, Select, Autocomplete,
} from '@mui/material';
import {
    ArrowBack, Logout, Download, Add, Edit, Delete, Search, Clear,
    Folder, Email as EmailIcon, Close as CloseIcon, WifiTethering as CableIcon,
    Router as InternetIcon, ForwardToInbox as ResendIcon, 
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import { useNavigate } from 'react-router-dom';

const API_URL = process.env.REACT_APP_API_URL || '/api';

const SERVICE_COLORS = {
    cable: '#7b1fa2',
    internet: '#0288d1',
};

function Complaints() {
    const navigate = useNavigate();
    const isMobile = useMediaQuery('(max-width:900px)');

    const [view, setView] = useState('archive'); // 'archive' | 'list'

    // Archive
    const [months, setMonths] = useState([]);
    const [monthsLoading, setMonthsLoading] = useState(true);
    const [selectedMonth, setSelectedMonth] = useState(null); // { year, month, label }

    // List
    const [complaints, setComplaints] = useState([]);
    const [listLoading, setListLoading] = useState(false);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(50);

    // Filters
    const [serviceFilter, setServiceFilter] = useState(''); // '', 'cable', 'internet'
    const [search, setSearch] = useState('');

    // Dialog
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);
    const [subjects, setSubjects] = useState([]);
    const [modes, setModes] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [customersLoading, setCustomersLoading] = useState(false);

    const [formData, setFormData] = useState({
        service_type: 'cable',
        complaint_date: new Date().toISOString().slice(0, 10),
        complaint_mode: 'Phone (WhatsApp)',
        subject: '',
        description: '',
        customer_id: null,
        action_date: '',
        action_notes: '',
    });
    const [formErrors, setFormErrors] = useState({});

    // Email dialog
    const [emailDialogOpen, setEmailDialogOpen] = useState(false);
    const [emailRecipients, setEmailRecipients] = useState('');
    const [emailing, setEmailing] = useState(false);

    // Download state
    const [downloading, setDownloading] = useState(false);
    // Resend email
    const [resendingId, setResendingId] = useState(null);

    // ---------------- Load archive on mount ----------------
    useEffect(() => {
        fetchMonths();
    }, []);

    // ---------------- Fetch when in list view ----------------
    useEffect(() => {
        if (view === 'list') fetchComplaints();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view, page, rowsPerPage, serviceFilter, search, selectedMonth]);

    // ---------------- Fetch subjects/modes when service changes ----------------
    useEffect(() => {
        fetchSubjects(formData.service_type);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [formData.service_type]);

    // ---------------- Fetch customers when dialog opens ----------------
    useEffect(() => {
        if (dialogOpen) fetchCustomers();
    }, [dialogOpen]);

    const fetchMonths = async () => {
        try {
            setMonthsLoading(true);
            const token = localStorage.getItem('token');
            const r = await axios.get(`${API_URL}/complaints/months`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setMonths(r.data.months || []);
        } catch (e) {
            console.error('Months fetch error:', e);
            toast.error('Failed to load complaint months');
        } finally {
            setMonthsLoading(false);
        }
    };

    const fetchComplaints = useCallback(async () => {
        if (!selectedMonth) return;
        try {
            setListLoading(true);
            const token = localStorage.getItem('token');
            const params = {
                year: selectedMonth.year,
                month: selectedMonth.month,
                page: page + 1,
                per_page: rowsPerPage,
            };
            if (serviceFilter) params.service_type = serviceFilter;
            if (search) params.search = search;

            const r = await axios.get(`${API_URL}/complaints`, {
                params,
                headers: { Authorization: `Bearer ${token}` },
            });
            setComplaints(r.data.complaints || []);
            setTotal(r.data.total || 0);
        } catch (e) {
            console.error('List error:', e);
            toast.error('Failed to load complaints');
        } finally {
            setListLoading(false);
        }
    }, [selectedMonth, page, rowsPerPage, serviceFilter, search]);

    const fetchSubjects = async (serviceType) => {
        try {
            const token = localStorage.getItem('token');
            const r = await axios.get(`${API_URL}/complaints/subjects`, {
                params: { service_type: serviceType },
                headers: { Authorization: `Bearer ${token}` },
            });
            setSubjects(r.data.subjects || []);
            setModes(r.data.modes || []);
        } catch (e) {
            console.error('Subjects error:', e);
        }
    };

    const fetchCustomers = async () => {
        try {
            setCustomersLoading(true);
            const token = localStorage.getItem('token');
            const r = await axios.get(`${API_URL}/customers`, {
                params: { per_page: 500 },
                headers: { Authorization: `Bearer ${token}` },
            });
            setCustomers(r.data.customers || []);
        } catch (e) {
            console.error('Customers error:', e);
        } finally {
            setCustomersLoading(false);
        }
    };

    // ---------------- Actions ----------------
    const openMonth = (month) => {
        setSelectedMonth(month);
        setView('list');
        setPage(0);
        setServiceFilter('');
        setSearch('');
    };

    const backToArchive = () => {
        setView('archive');
        setSelectedMonth(null);
        fetchMonths();
    };

    const openCreateDialog = () => {
        setEditing(null);
        setFormData({
            service_type: 'cable',
            complaint_date: new Date().toISOString().slice(0, 10),
            complaint_mode: 'Phone (WhatsApp)',
            subject: '',
            description: '',
            customer_id: null,
            action_date: '',
            action_notes: '',
        });
        setFormErrors({});
        setDialogOpen(true);
    };

    const openEditDialog = (c) => {
        setEditing(c);
        setFormData({
            service_type: c.service_type,
            complaint_date: c.complaint_date || '',
            complaint_mode: c.complaint_mode || 'Phone (WhatsApp)',
            subject: c.subject || '',
            description: c.description || '',
            customer_id: c.customer_id || null,
            action_date: c.action_date || '',
            action_notes: c.action_notes || '',
        });
        setFormErrors({});
        setDialogOpen(true);
    };

    const validateForm = () => {
        const errors = {};
        if (!formData.service_type) errors.service_type = 'Service type is required';
        if (!formData.complaint_date) errors.complaint_date = 'Complaint date is required';
        if (!formData.subject) errors.subject = 'Subject is required';
        setFormErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleSave = async () => {
        if (!validateForm()) return;
        try {
            setSaving(true);
            const token = localStorage.getItem('token');
            const payload = {
                service_type: formData.service_type,
                complaint_date: formData.complaint_date,
                complaint_mode: formData.complaint_mode,
                subject: formData.subject,
                description: formData.description || null,
                customer_id: formData.customer_id || null,
                action_date: formData.action_date || null,
                action_notes: formData.action_notes || null,
            };

            if (editing) {
                await axios.put(
                    `${API_URL}/complaints/${editing.id}`,
                    payload,
                    { headers: { Authorization: `Bearer ${token}` } }
                );
                toast.success('Complaint updated');
            } else {
                await axios.post(`${API_URL}/complaints`, payload, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                toast.success('Complaint recorded');
            }

            setDialogOpen(false);
            setEditing(null);
            fetchComplaints();
            fetchMonths();
        } catch (e) {
            toast.error(e.response?.data?.error || 'Save failed');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (c) => {
        if (!window.confirm(`Delete complaint: "${c.subject}"?`)) return;
        try {
            const token = localStorage.getItem('token');
            await axios.delete(`${API_URL}/complaints/${c.id}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            toast.success('Complaint deleted');
            fetchComplaints();
            fetchMonths();
        } catch (e) {
            toast.error(e.response?.data?.error || 'Delete failed');
        }
    };

    const handleResendResolutionEmail = async (c) => {
    if (!c.action_date) {
        toast.warn('This complaint has no action date yet — mark it resolved first.');
        return;
    }
    if (!c.customer_id) {
        toast.warn('No customer linked to this complaint.');
        return;
    }
    if (!window.confirm(
        `Resend the resolution email to ${c.customer_name || 'this customer'}?`
    )) return;

    try {
        setResendingId(c.id);
        const token = localStorage.getItem('token');
        const r = await axios.post(
            `${API_URL}/complaints/${c.id}/resend-resolution-email`,
            {},
            { headers: { Authorization: `Bearer ${token}` } }
        );
        toast.success(r.data?.message || 'Resolution email sent');
    } catch (e) {
        toast.error(e.response?.data?.error || 'Resend failed');
    } finally {
        setResendingId(null);
    }
    };

    const handleDownload = async () => {
        if (!selectedMonth) return;
        try {
            setDownloading(true);
            const token = localStorage.getItem('token');
            const r = await axios.get(`${API_URL}/complaints/export-excel`, {
                params: { year: selectedMonth.year, month: selectedMonth.month },
                headers: { Authorization: `Bearer ${token}` },
                responseType: 'blob',
                validateStatus: () => true,
            });

            const ct = r.headers['content-type'] || '';
            if (r.status !== 200 || ct.includes('application/json')) {
                let msg = 'Download failed';
                try {
                    const text = await r.data.text();
                    const parsed = JSON.parse(text);
                    msg = parsed.error || msg;
                } catch { /* ignore */ }
                throw new Error(msg);
            }

            const filename = `Complaints_${selectedMonth.year}_${String(selectedMonth.month).padStart(2, '0')}.xlsx`;
            const url = window.URL.createObjectURL(new Blob([r.data]));
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            toast.success(`${filename} downloaded`);
        } catch (e) {
            toast.error(e.message || 'Download failed');
        } finally {
            setDownloading(false);
        }
    };

    const openEmailDialog = () => {
        setEmailRecipients('');
        setEmailDialogOpen(true);
    };

    const handleEmailSend = async () => {
        if (!selectedMonth) return;
        try {
            setEmailing(true);
            const token = localStorage.getItem('token');
            const r = await axios.post(
                `${API_URL}/complaints/email`,
                {
                    year: selectedMonth.year,
                    month: selectedMonth.month,
                    recipients: emailRecipients || undefined,
                },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            toast.success(r.data?.message || 'Complaints emailed');
            setEmailDialogOpen(false);
        } catch (e) {
            toast.error(e.response?.data?.error || 'Email failed');
        } finally {
            setEmailing(false);
        }
    };

    const handleLogout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('isp_id');
        localStorage.removeItem('company_name');
        navigate('/login');
    };

    const getServiceChip = (st) => (
        <Chip
            size="small"
            label={st.toUpperCase()}
            sx={{
                bgcolor: SERVICE_COLORS[st] || '#757575',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.7rem',
            }}
        />
    );

    const fmtDate = (iso) => {
        if (!iso) return '—';
        const [y, m, d] = iso.split('-');
        return `${d}.${m}.${y}`;
    };

    // ============================================================
    // RENDER
    // ============================================================
    return (
        <Box sx={{ minHeight: '100vh', bgcolor: '#f5f7fa' }}>
            <AppBar
                position="static"
                elevation={0}
                sx={{
                    background: 'linear-gradient(90deg, #1565c0 0%, #1976d2 100%)',
                    boxShadow: '0 2px 12px rgba(21, 101, 192, 0.25)',
                }}
            >
                <Toolbar sx={{ gap: 1 }}>
                    <IconButton color="inherit" edge="start" onClick={() => navigate('/')}>
                        <ArrowBack />
                    </IconButton>
                    <Typography
                        variant="h6"
                        sx={{ flexGrow: 1, fontWeight: 600, fontSize: { xs: '1rem', md: '1.25rem' } }}
                    >
                        Complaints
                    </Typography>

                    {view === 'list' && (
                        <Button
                            color="inherit"
                            startIcon={<Folder />}
                            onClick={backToArchive}
                            sx={{ borderRadius: 2, textTransform: 'none' }}
                        >
                            {isMobile ? '' : 'Back to Archives'}
                        </Button>
                    )}

                    {view === 'list' && (
                        <>
                            <Button
                                color="inherit"
                                startIcon={<Download />}
                                onClick={handleDownload}
                                disabled={downloading}
                                sx={{ borderRadius: 2, textTransform: 'none' }}
                            >
                                {isMobile ? '' : 'Excel'}
                            </Button>
                            <Button
                                color="inherit"
                                startIcon={<EmailIcon />}
                                onClick={openEmailDialog}
                                sx={{ borderRadius: 2, textTransform: 'none' }}
                            >
                                {isMobile ? '' : 'Email'}
                            </Button>
                        </>
                    )}

                    <Button
                        color="inherit"
                        startIcon={<Add />}
                        onClick={openCreateDialog}
                        sx={{ borderRadius: 2, textTransform: 'none' }}
                    >
                        {isMobile ? '' : 'Add Complaint'}
                    </Button>

                    <Button
                        color="inherit"
                        startIcon={<Logout />}
                        onClick={handleLogout}
                        sx={{ borderRadius: 2, textTransform: 'none' }}
                    >
                        {isMobile ? '' : 'Logout'}
                    </Button>
                </Toolbar>
            </AppBar>

            <Box sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
                {/* ================= ARCHIVE VIEW ================= */}
                {view === 'archive' && (
                    <>
                        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1, color: '#1a237e' }}>
                            Monthly Complaints
                        </Typography>
                        <Typography variant="body2" color="textSecondary" sx={{ mb: 3 }}>
                            Click a folder to view and manage complaints for that month.
                        </Typography>

                        {monthsLoading ? (
                            <Box sx={{ textAlign: 'center', py: 8 }}>
                                <CircularProgress />
                            </Box>
                        ) : months.length === 0 ? (
                            <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
                                <Typography color="textSecondary">
                                    No complaints recorded yet.
                                </Typography>
                                <Button
                                    variant="contained"
                                    startIcon={<Add />}
                                    onClick={openCreateDialog}
                                    sx={{ mt: 2, borderRadius: 2, textTransform: 'none' }}
                                >
                                    Record First Complaint
                                </Button>
                            </Paper>
                        ) : (
                            <Grid container spacing={2}>
                                {months.map((m) => (
                                    <Grid item xs={12} sm={6} md={4} lg={3} key={`${m.year}-${m.month}`}>
                                        <Paper
                                            sx={{
                                                p: 2.5,
                                                borderRadius: 3,
                                                border: '1px solid #eaeef2',
                                                cursor: 'pointer',
                                                transition: 'all 0.2s',
                                                '&:hover': {
                                                    boxShadow: '0 8px 20px rgba(0,0,0,0.08)',
                                                    transform: 'translateY(-2px)',
                                                },
                                            }}
                                            onClick={() => openMonth(m)}
                                        >
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
                                                <Folder sx={{ color: '#1976d2', fontSize: 32 }} />
                                                <Box>
                                                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                                                        {m.label}
                                                    </Typography>
                                                    <Typography variant="caption" color="textSecondary">
                                                        {m.total} complaint{m.total !== 1 ? 's' : ''}
                                                    </Typography>
                                                </Box>
                                            </Box>

                                            <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
                                                {m.cable > 0 && (
                                                    <Chip
                                                        size="small"
                                                        label={`${m.cable} cable`}
                                                        sx={{
                                                            bgcolor: SERVICE_COLORS.cable,
                                                            color: '#fff',
                                                            fontWeight: 600,
                                                            fontSize: '0.7rem',
                                                        }}
                                                    />
                                                )}
                                                {m.internet > 0 && (
                                                    <Chip
                                                        size="small"
                                                        label={`${m.internet} internet`}
                                                        sx={{
                                                            bgcolor: SERVICE_COLORS.internet,
                                                            color: '#fff',
                                                            fontWeight: 600,
                                                            fontSize: '0.7rem',
                                                        }}
                                                    />
                                                )}
                                            </Stack>
                                        </Paper>
                                    </Grid>
                                ))}
                            </Grid>
                        )}
                    </>
                )}

                {/* ================= LIST VIEW ================= */}
                {view === 'list' && selectedMonth && (
                    <>
                        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1, color: '#1a237e' }}>
                            {selectedMonth.label} — Complaints
                        </Typography>
                        <Typography variant="body2" color="textSecondary" sx={{ mb: 3 }}>
                            Total: {total} complaint{total !== 1 ? 's' : ''}
                        </Typography>

                        {/* Filters */}
                        <Paper sx={{ p: 2, mb: 2, borderRadius: 3 }}>
                            <Grid container spacing={2}>
                                <Grid item xs={12} sm={4}>
                                    <TextField
                                        placeholder="Search subject, description, customer…"
                                        value={search}
                                        onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                                        size="small"
                                        fullWidth
                                        InputProps={{
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <Search fontSize="small" />
                                                </InputAdornment>
                                            ),
                                            endAdornment: search && (
                                                <InputAdornment position="end">
                                                    <IconButton size="small" onClick={() => { setSearch(''); setPage(0); }}>
                                                        <Clear fontSize="small" />
                                                    </IconButton>
                                                </InputAdornment>
                                            ),
                                            sx: { borderRadius: 2, bgcolor: '#fff' },
                                        }}
                                    />
                                </Grid>
                                <Grid item xs={12} sm={3}>
                                    <FormControl fullWidth size="small">
                                        <InputLabel>Service</InputLabel>
                                        <Select
                                            value={serviceFilter}
                                            label="Service"
                                            onChange={(e) => { setServiceFilter(e.target.value); setPage(0); }}
                                        >
                                            <MenuItem value="">All</MenuItem>
                                            <MenuItem value="cable">Cable</MenuItem>
                                            <MenuItem value="internet">Internet</MenuItem>
                                        </Select>
                                    </FormControl>
                                </Grid>
                            </Grid>
                        </Paper>

                        {/* Table */}
                        <Paper sx={{ borderRadius: 3, overflow: 'hidden' }}>
                            <TableContainer>
                                <Table size="small">
                                    <TableHead>
                                        <TableRow>
                                            <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Date</TableCell>
                                            <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Service</TableCell>
                                            <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Mode</TableCell>
                                            <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Subject</TableCell>
                                            <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Customer</TableCell>
                                            <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Action Date</TableCell>
                                            <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Actions</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {listLoading ? (
                                            <TableRow>
                                                <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                                                    <CircularProgress />
                                                </TableCell>
                                            </TableRow>
                                        ) : complaints.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                                                    <Typography color="textSecondary">
                                                        No complaints for this month with the current filters
                                                    </Typography>
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            complaints.map((c) => (
                                                <TableRow key={c.id} hover>
                                                    <TableCell>{fmtDate(c.complaint_date)}</TableCell>
                                                    <TableCell>{getServiceChip(c.service_type)}</TableCell>
                                                    <TableCell>{c.complaint_mode}</TableCell>
                                                    <TableCell>
                                                        <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                                            {c.subject}
                                                        </Typography>
                                                        {c.description && (
                                                            <Typography variant="caption" color="textSecondary" noWrap>
                                                                {c.description}
                                                            </Typography>
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        {c.customer_name ? (
                                                            <>
                                                                <Typography variant="body2">{c.customer_name}</Typography>
                                                                <Typography variant="caption" color="textSecondary">
                                                                    {c.customer_vlan}
                                                                </Typography>
                                                            </>
                                                        ) : (
                                                            <Typography variant="caption" color="textSecondary">—</Typography>
                                                        )}
                                                    </TableCell>
                                                    <TableCell>{fmtDate(c.action_date)}</TableCell>
                                                    <TableCell align="right">
                                                        <Tooltip title={
                                                            !c.action_date ? 'Not resolved yet'
                                                            : !c.customer_id ? 'No customer linked'
                                                            : 'Resend resolution email'
                                                        }>
                                                            <span>
                                                                <IconButton
                                                                    size="small"
                                                                    color="primary"
                                                                    disabled={!c.action_date || !c.customer_id || resendingId === c.id}
                                                                    onClick={() => handleResendResolutionEmail(c)}
                                                                >
                                                                    {resendingId === c.id
                                                                        ? <CircularProgress size={16} />
                                                                        : <ResendIcon fontSize="small" />}
                                                                </IconButton>
                                                            </span>
                                                        </Tooltip>
                                                        <Tooltip title="Edit">
                                                            <IconButton size="small" onClick={() => openEditDialog(c)}>
                                                                <Edit fontSize="small" />
                                                            </IconButton>
                                                        </Tooltip>
                                                        <Tooltip title="Delete">
                                                            <IconButton size="small" color="error" onClick={() => handleDelete(c)}>
                                                                <Delete fontSize="small" />
                                                            </IconButton>
                                                        </Tooltip>
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        )}
                                    </TableBody>
                                </Table>
                            </TableContainer>

                            <TablePagination
                                component="div"
                                count={total}
                                page={page}
                                onPageChange={(e, p) => setPage(p)}
                                rowsPerPage={rowsPerPage}
                                onRowsPerPageChange={(e) => {
                                    setRowsPerPage(parseInt(e.target.value, 10));
                                    setPage(0);
                                }}
                                rowsPerPageOptions={[25, 50, 100, 200]}
                            />
                        </Paper>
                    </>
                )}
            </Box>

            {/* ============== ADD/EDIT DIALOG ============== */}
            <Dialog
                open={dialogOpen}
                onClose={() => !saving && setDialogOpen(false)}
                maxWidth="sm"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 600 }}>
                    {editing ? 'Edit Complaint' : 'New Complaint'}
                </DialogTitle>
                <DialogContent dividers>
                    <Stack spacing={2} sx={{ mt: 1 }}>
                        <FormControl fullWidth>
                            <InputLabel>Service Type *</InputLabel>
                            <Select
                                value={formData.service_type}
                                label="Service Type *"
                                onChange={(e) => setFormData({ ...formData, service_type: e.target.value, subject: '' })}
                            >
                                <MenuItem value="cable">Cable</MenuItem>
                                <MenuItem value="internet">Internet</MenuItem>
                            </Select>
                        </FormControl>

                        <TextField
                            label="Complaint Date *"
                            type="date"
                            value={formData.complaint_date}
                            onChange={(e) => setFormData({ ...formData, complaint_date: e.target.value })}
                            fullWidth
                            InputLabelProps={{ shrink: true }}
                            error={!!formErrors.complaint_date}
                            helperText={formErrors.complaint_date}
                        />

                        <FormControl fullWidth>
                            <InputLabel>Complaint Mode</InputLabel>
                            <Select
                                value={formData.complaint_mode}
                                label="Complaint Mode"
                                onChange={(e) => setFormData({ ...formData, complaint_mode: e.target.value })}
                            >
                                {modes.map((m) => (
                                    <MenuItem key={m} value={m}>{m}</MenuItem>
                                ))}
                            </Select>
                        </FormControl>

                        <FormControl fullWidth error={!!formErrors.subject}>
                            <InputLabel>Subject *</InputLabel>
                            <Select
                                value={formData.subject}
                                label="Subject *"
                                onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                            >
                                {subjects.map((s) => (
                                    <MenuItem key={s} value={s}>{s}</MenuItem>
                                ))}
                            </Select>
                        </FormControl>

                        <TextField
                            label="Description / Notes"
                            value={formData.description}
                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                            fullWidth
                            multiline
                            rows={2}
                        />

                        <Autocomplete
                            options={customers}
                            getOptionLabel={(o) =>
                                o ? `${o.customer_name} (${o.customer_id})` : ''
                            }
                            value={customers.find((c) => c.id === formData.customer_id) || null}
                            onChange={(e, newVal) =>
                                setFormData({ ...formData, customer_id: newVal ? newVal.id : null })
                            }
                            loading={customersLoading}
                            renderInput={(params) => (
                                <TextField
                                    {...params}
                                    label="Customer (optional)"
                                    placeholder="Search by name or VLAN…"
                                />
                            )}
                        />

                        <TextField
                            label="Action Date"
                            type="date"
                            value={formData.action_date}
                            onChange={(e) => setFormData({ ...formData, action_date: e.target.value })}
                            fullWidth
                            InputLabelProps={{ shrink: true }}
                        />

                        <TextField
                            label="Action Notes"
                            value={formData.action_notes}
                            onChange={(e) => setFormData({ ...formData, action_notes: e.target.value })}
                            fullWidth
                            multiline
                            rows={2}
                        />
                    </Stack>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button
                        onClick={() => setDialogOpen(false)}
                        disabled={saving}
                        sx={{ textTransform: 'none' }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handleSave}
                        disabled={saving}
                        startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                    >
                        {saving ? 'Saving…' : editing ? 'Update' : 'Record'}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ============== EMAIL DIALOG ============== */}
            <Dialog
                open={emailDialogOpen}
                onClose={() => setEmailDialogOpen(false)}
                maxWidth="sm"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 600 }}>Email Complaints Report</DialogTitle>
                <DialogContent dividers>
                    <Typography variant="body2" sx={{ mb: 2 }}>
                        Sending: <strong>{selectedMonth?.label}</strong>
                    </Typography>
                    <TextField
                        fullWidth
                        label="Recipients (comma-separated)"
                        value={emailRecipients}
                        onChange={(e) => setEmailRecipients(e.target.value)}
                        placeholder="bicma@example.bt, revenue@skd.bt"
                        helperText="Leave blank to use the default recipients from .env"
                        multiline
                        rows={2}
                    />
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button
                        onClick={() => setEmailDialogOpen(false)}
                        disabled={emailing}
                        sx={{ textTransform: 'none' }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        color="secondary"
                        onClick={handleEmailSend}
                        disabled={emailing}
                        startIcon={emailing ? <CircularProgress size={16} color="inherit" /> : <EmailIcon />}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                    >
                        {emailing ? 'Sending…' : 'Send Email'}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}

export default Complaints;