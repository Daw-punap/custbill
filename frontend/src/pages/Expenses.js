import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
    Box, Typography, Paper, Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, TablePagination, TextField, Button, Chip,
    IconButton, Dialog, DialogTitle, DialogContent, DialogActions,
    MenuItem, CircularProgress, AppBar, Toolbar,
    Grid, Tooltip, InputAdornment, Stack,
    useMediaQuery, Menu,
    FormControl, InputLabel, Select,
} from '@mui/material';
import {
    Search, Clear,
    Edit, Delete, Add, ArrowBack, Download,
    AttachMoney,
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import { useNavigate, useLocation } from 'react-router-dom';

const API_URL = process.env.REACT_APP_API_URL || '/api';

const CATEGORIES = [
    'bandwidth', 'salaries', 'equipment', 'rent',
    'utilities', 'marketing', 'maintenance', 'taxes', 'misc',
];

const CATEGORY_COLORS = {
    bandwidth: '#1976d2',
    salaries: '#7b1fa2',
    equipment: '#0288d1',
    rent: '#ed6c02',
    utilities: '#388e3c',
    marketing: '#c2185b',
    maintenance: '#f57c00',
    taxes: '#c62828',
    misc: '#757575',
};

const STATUS_COLORS = {
    paid: 'success',
    pending: 'warning',
    cancelled: 'default',
};

function Expenses() {
    const navigate = useNavigate();
    const location = useLocation();
    const isMobile = useMediaQuery('(max-width:900px)');

    const [expenses, setExpenses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(25);
    const [total, setTotal] = useState(0);
    const [filteredTotal, setFilteredTotal] = useState(0);

    const [yearFilter, setYearFilter] = useState(new Date().getFullYear());
    const [monthFilter, setMonthFilter] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [search, setSearch] = useState('');

    const [openDialog, setOpenDialog] = useState(false);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);

    const [formData, setFormData] = useState({
        expense_date: new Date().toISOString().slice(0, 10),
        category: 'bandwidth',
        subcategory: '',
        vendor: '',
        description: '',
        amount: '',
        payment_method: 'bank',
        payment_reference: '',
        paid_date: '',
        status: 'paid',
    });
    const [formErrors, setFormErrors] = useState({});

    const [summary, setSummary] = useState(null);
    const [menuAnchor, setMenuAnchor] = useState(null);
    const [menuExpense, setMenuExpense] = useState(null);

    useEffect(() => {
        fetchExpenses();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [page, rowsPerPage, yearFilter, monthFilter, categoryFilter, statusFilter, search]);

    useEffect(() => {
        fetchSummary();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [yearFilter, monthFilter]);

    // Handle ?action=add
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        if (params.get('action') === 'add') {
            resetForm();
            setOpenDialog(true);
            navigate('/expenses', { replace: true });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.search, navigate]);

    const fetchExpenses = async () => {
        try {
            setLoading(true);
            const token = localStorage.getItem('token');
            if (!token) { navigate('/login'); return; }

            const params = {
                page: page + 1,
                per_page: rowsPerPage,
            };
            if (yearFilter) params.year = yearFilter;
            if (monthFilter) params.month = monthFilter;
            if (categoryFilter) params.category = categoryFilter;
            if (statusFilter) params.status = statusFilter;
            if (search) params.search = search;

            const response = await axios.get(`${API_URL}/expenses`, {
                params,
                headers: { Authorization: `Bearer ${token}` },
            });
            setExpenses(response.data.expenses || []);
            setTotal(response.data.total || 0);
            setFilteredTotal(response.data.filtered_total_amount || 0);
        } catch (error) {
            console.error('Fetch error:', error);
            if (error.response?.status === 401) {
                localStorage.removeItem('token');
                navigate('/login');
            } else {
                toast.error('Failed to load expenses');
            }
        } finally {
            setLoading(false);
        }
    };

    const fetchSummary = async () => {
        try {
            const token = localStorage.getItem('token');
            if (!token) return;
            const params = {};
            if (yearFilter) params.year = yearFilter;
            if (monthFilter) params.month = monthFilter;
            const r = await axios.get(`${API_URL}/expenses/summary`, {
                params,
                headers: { Authorization: `Bearer ${token}` },
            });
            setSummary(r.data);
        } catch (e) {
            console.error('Summary error:', e);
        }
    };

    const validateForm = () => {
        const errors = {};
        if (!formData.expense_date) errors.expense_date = 'Date is required';
        if (!formData.category) errors.category = 'Category is required';
        if (!formData.amount) errors.amount = 'Amount is required';
        else if (parseFloat(formData.amount) <= 0) errors.amount = 'Amount must be > 0';
        setFormErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleSubmit = async () => {
        try {
            if (!validateForm()) {
                toast.error('Please fix the errors');
                return;
            }
            setSaving(true);
            const token = localStorage.getItem('token');
            const payload = {
                expense_date: formData.expense_date,
                category: formData.category,
                subcategory: formData.subcategory || null,
                vendor: formData.vendor || null,
                description: formData.description || null,
                amount: parseFloat(formData.amount),
                payment_method: formData.payment_method || null,
                payment_reference: formData.payment_reference || null,
                paid_date: formData.paid_date || null,
                status: formData.status,
            };

            if (editing) {
                await axios.put(
                    `${API_URL}/expenses/${editing.id}`,
                    payload,
                    { headers: { Authorization: `Bearer ${token}` } }
                );
                toast.success('Expense updated');
            } else {
                await axios.post(
                    `${API_URL}/expenses`,
                    payload,
                    { headers: { Authorization: `Bearer ${token}` } }
                );
                toast.success('Expense added');
            }

            setOpenDialog(false);
            setEditing(null);
            resetForm();
            fetchExpenses();
            fetchSummary();
        } catch (error) {
            toast.error(error.response?.data?.error || 'Failed to save');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (exp) => {
        if (!window.confirm(`Delete expense: ${exp.category} — Nu. ${exp.amount}?`)) return;
        try {
            const token = localStorage.getItem('token');
            await axios.delete(`${API_URL}/expenses/${exp.id}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            toast.success('Expense deleted');
            fetchExpenses();
            fetchSummary();
        } catch (error) {
            toast.error(error.response?.data?.error || 'Failed to delete');
        }
    };

    const handleExportExcel = async () => {
        try {
            const token = localStorage.getItem('token');
            const params = {};
            if (yearFilter) params.year = yearFilter;
            if (monthFilter) params.month = monthFilter;
            if (categoryFilter) params.category = categoryFilter;

            const r = await axios.get(`${API_URL}/expenses/export-excel`, {
                params,
                headers: { Authorization: `Bearer ${token}` },
                responseType: 'blob',
            });
            const url = window.URL.createObjectURL(new Blob([r.data]));
            const a = document.createElement('a');
            a.href = url;
            a.download = `Expenses_${new Date().toISOString().slice(0, 10)}.xlsx`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            toast.success('Excel downloaded');
        } catch (error) {
            toast.error('Export failed');
        }
    };

 

    const resetForm = () => {
        setFormData({
            expense_date: new Date().toISOString().slice(0, 10),
            category: 'bandwidth',
            subcategory: '',
            vendor: '',
            description: '',
            amount: '',
            payment_method: 'bank',
            payment_reference: '',
            paid_date: '',
            status: 'paid',
        });
        setFormErrors({});
        setEditing(null);
    };

    const openEditDialog = (exp) => {
        setEditing(exp);
        setFormData({
            expense_date: exp.expense_date || '',
            category: exp.category || 'misc',
            subcategory: exp.subcategory || '',
            vendor: exp.vendor || '',
            description: exp.description || '',
            amount: exp.amount || '',
            payment_method: exp.payment_method || '',
            payment_reference: exp.payment_reference || '',
            paid_date: exp.paid_date || '',
            status: exp.status || 'paid',
        });
        setOpenDialog(true);
    };

    const openMenu = (event, exp) => {
        setMenuAnchor(event.currentTarget);
        setMenuExpense(exp);
    };
    const closeMenu = () => {
        setMenuAnchor(null);
        setMenuExpense(null);
    };
    const menuAction = (fn) => {
        if (menuExpense) fn(menuExpense);
        closeMenu();
    };

    const getCategoryChip = (cat) => (
        <Chip
            label={cat.toUpperCase()}
            size="small"
            sx={{
                bgcolor: CATEGORY_COLORS[cat] || '#757575',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.7rem',
            }}
        />
    );

    const getStatusChip = (status) => (
        <Chip
            label={(status || '').toUpperCase()}
            size="small"
            color={STATUS_COLORS[status] || 'default'}
            sx={{ fontWeight: 600, fontSize: '0.7rem' }}
        />
    );

    const fmtMoney = (n) =>
        `Nu. ${Number(n || 0).toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })}`;

    const monthNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December',
    ];

    const currentYear = new Date().getFullYear();
    const years = [currentYear, currentYear - 1, currentYear - 2];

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
                        sx={{
                            flexGrow: 1,
                            fontWeight: 600,
                            fontSize: { xs: '1rem', md: '1.25rem' },
                        }}
                    >
                        Expenses
                    </Typography>

                    <Button
                        color="inherit"
                        startIcon={<Download />}
                        onClick={handleExportExcel}
                        sx={{ borderRadius: 2, textTransform: 'none' }}
                    >
                        {isMobile ? '' : 'Export'}
                    </Button>
                    <Button
                        color="inherit"
                        startIcon={<Add />}
                        onClick={() => { resetForm(); setOpenDialog(true); }}
                        sx={{ borderRadius: 2, textTransform: 'none' }}
                    >
                        {isMobile ? 'Add' : 'Add Expense'}
                    </Button>
                   
                </Toolbar>
            </AppBar>

            <Box sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
                {/* ===== Summary cards ===== */}
                <Grid container spacing={2} sx={{ mb: 3 }}>
                    <Grid item xs={12} sm={6} md={4}>
                        <Paper sx={{ p: 2.5, borderRadius: 3 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                                <AttachMoney sx={{ color: '#1976d2' }} />
                                <Typography variant="subtitle2" color="textSecondary">
                                    Filtered Total
                                </Typography>
                            </Box>
                            <Typography variant="h4" sx={{ fontWeight: 700, color: '#1976d2' }}>
                                {fmtMoney(filteredTotal)}
                            </Typography>
                            <Typography variant="caption" color="textSecondary">
                                {total} expense{total !== 1 ? 's' : ''}
                            </Typography>
                        </Paper>
                    </Grid>
                    {summary && summary.by_category?.slice(0, 2).map((c) => (
                        <Grid item xs={12} sm={6} md={4} key={c.category}>
                            <Paper sx={{ p: 2.5, borderRadius: 3 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                                    <Box sx={{
                                        width: 12, height: 12, borderRadius: '50%',
                                        bgcolor: CATEGORY_COLORS[c.category] || '#757575',
                                    }} />
                                    <Typography variant="subtitle2" color="textSecondary">
                                        {c.category.toUpperCase()} (period)
                                    </Typography>
                                </Box>
                                <Typography variant="h4" sx={{ fontWeight: 700, color: CATEGORY_COLORS[c.category] || '#333' }}>
                                    {fmtMoney(c.total)}
                                </Typography>
                                <Typography variant="caption" color="textSecondary">
                                    {c.count} entr{c.count !== 1 ? 'ies' : 'y'}
                                </Typography>
                            </Paper>
                        </Grid>
                    ))}
                </Grid>

                {/* ===== Filters ===== */}
                <Paper sx={{ mb: 2, p: 2, borderRadius: 3 }}>
                    <Grid container spacing={2}>
                        <Grid item xs={12} sm={6} md={2}>
                            <FormControl fullWidth size="small">
                                <InputLabel>Year</InputLabel>
                                <Select
                                    value={yearFilter}
                                    label="Year"
                                    onChange={(e) => { setYearFilter(e.target.value); setPage(0); }}
                                >
                                    <MenuItem value="">All</MenuItem>
                                    {years.map((y) => (
                                        <MenuItem key={y} value={y}>{y}</MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        </Grid>
                        <Grid item xs={12} sm={6} md={2}>
                            <FormControl fullWidth size="small">
                                <InputLabel>Month</InputLabel>
                                <Select
                                    value={monthFilter}
                                    label="Month"
                                    onChange={(e) => { setMonthFilter(e.target.value); setPage(0); }}
                                >
                                    <MenuItem value="">All</MenuItem>
                                    {monthNames.map((name, idx) => (
                                        <MenuItem key={idx + 1} value={idx + 1}>{name}</MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        </Grid>
                        <Grid item xs={12} sm={6} md={2}>
                            <FormControl fullWidth size="small">
                                <InputLabel>Category</InputLabel>
                                <Select
                                    value={categoryFilter}
                                    label="Category"
                                    onChange={(e) => { setCategoryFilter(e.target.value); setPage(0); }}
                                >
                                    <MenuItem value="">All</MenuItem>
                                    {CATEGORIES.map((c) => (
                                        <MenuItem key={c} value={c}>{c}</MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        </Grid>
                        <Grid item xs={12} sm={6} md={2}>
                            <FormControl fullWidth size="small">
                                <InputLabel>Status</InputLabel>
                                <Select
                                    value={statusFilter}
                                    label="Status"
                                    onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}
                                >
                                    <MenuItem value="">All</MenuItem>
                                    <MenuItem value="paid">Paid</MenuItem>
                                    <MenuItem value="pending">Pending</MenuItem>
                                    <MenuItem value="cancelled">Cancelled</MenuItem>
                                </Select>
                            </FormControl>
                        </Grid>
                        <Grid item xs={12} sm={12} md={4}>
                            <TextField
                                placeholder="Search vendor, description, reference..."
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
                    </Grid>
                </Paper>

                {/* ===== Table (desktop) / cards (mobile) ===== */}
                {isMobile ? (
                    <Stack spacing={1.5}>
                        {loading ? (
                            <Box sx={{ textAlign: 'center', py: 6 }}>
                                <CircularProgress />
                            </Box>
                        ) : expenses.length === 0 ? (
                            <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
                                <Typography color="textSecondary">No expenses found</Typography>
                            </Paper>
                        ) : (
                            expenses.map((exp) => (
                                <Paper
                                    key={exp.id}
                                    sx={{ p: 2, borderRadius: 2, border: '1px solid #eaeef2' }}
                                >
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                        <Box>
                                            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                                                {fmtMoney(exp.amount)}
                                            </Typography>
                                            <Typography variant="caption" color="textSecondary">
                                                {exp.expense_date}
                                            </Typography>
                                        </Box>
                                        {getCategoryChip(exp.category)}
                                    </Box>
                                    <Typography variant="body2" sx={{ mb: 0.5 }}>
                                        {exp.vendor || '—'}
                                    </Typography>
                                    <Typography variant="caption" color="textSecondary" sx={{ display: 'block', mb: 1 }}>
                                        {exp.description || 'No description'}
                                    </Typography>
                                    <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                                        {getStatusChip(exp.status)}
                                        <Box sx={{ flexGrow: 1 }} />
                                        <Button size="small" startIcon={<Edit />} onClick={() => openEditDialog(exp)}
                                            sx={{ textTransform: 'none' }}>Edit</Button>
                                        <Button size="small" color="error" startIcon={<Delete />}
                                            onClick={() => handleDelete(exp)}
                                            sx={{ textTransform: 'none' }}>Delete</Button>
                                    </Stack>
                                </Paper>
                            ))
                        )}

                        <Paper sx={{ mt: 2, borderRadius: 3, overflow: 'hidden' }}>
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
                                rowsPerPageOptions={[10, 25, 50, 100]}
                            />
                        </Paper>
                    </Stack>
                ) : (
                    <Paper sx={{ borderRadius: 3, overflow: 'hidden', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
                        <TableContainer>
                            <Table size="small">
                                <TableHead>
                                    <TableRow>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Date</TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Category</TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Vendor</TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Description</TableCell>
                                        <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Amount</TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Status</TableCell>
                                        <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Actions</TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {loading ? (
                                        <TableRow><TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                                            <CircularProgress /></TableCell></TableRow>
                                    ) : expenses.length === 0 ? (
                                        <TableRow><TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                                            <Typography color="textSecondary">No expenses found</Typography></TableCell></TableRow>
                                    ) : (
                                        expenses.map((exp) => (
                                            <TableRow key={exp.id} hover>
                                                <TableCell>{exp.expense_date}</TableCell>
                                                <TableCell>{getCategoryChip(exp.category)}</TableCell>
                                                <TableCell>{exp.vendor || '—'}</TableCell>
                                                <TableCell>
                                                    <Typography variant="body2" noWrap sx={{ maxWidth: 300 }}>
                                                        {exp.description || '—'}
                                                    </Typography>
                                                </TableCell>
                                                <TableCell align="right" sx={{ fontFamily: 'monospace', fontWeight: 500 }}>
                                                    {fmtMoney(exp.amount)}
                                                </TableCell>
                                                <TableCell>{getStatusChip(exp.status)}</TableCell>
                                                <TableCell align="right">
                                                    <Tooltip title="Edit">
                                                        <IconButton size="small" onClick={() => openEditDialog(exp)}>
                                                            <Edit fontSize="small" />
                                                        </IconButton>
                                                    </Tooltip>
                                                    <Tooltip title="Delete">
                                                        <IconButton size="small" color="error" onClick={() => handleDelete(exp)}>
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
                            rowsPerPageOptions={[10, 25, 50, 100]}
                            component="div"
                            count={total}
                            rowsPerPage={rowsPerPage}
                            page={page}
                            onPageChange={(e, p) => setPage(p)}
                            onRowsPerPageChange={(e) => {
                                setRowsPerPage(parseInt(e.target.value, 10));
                                setPage(0);
                            }}
                        />
                    </Paper>
                )}
            </Box>

            {/* ===== Mobile "more" menu (optional, kept for consistency) ===== */}
            <Menu
                anchorEl={menuAnchor}
                open={Boolean(menuAnchor)}
                onClose={closeMenu}
                PaperProps={{ sx: { borderRadius: 2, minWidth: 200 } }}
            >
                <MenuItem onClick={() => menuAction(openEditDialog)}>
                    <Edit fontSize="small" sx={{ mr: 1.5 }} />
                    Edit
                </MenuItem>
                <MenuItem onClick={() => menuAction(handleDelete)}>
                    <Delete fontSize="small" sx={{ mr: 1.5, color: '#c62828' }} />
                    <Typography color="error">Delete</Typography>
                </MenuItem>
            </Menu>

            {/* ===== Add/Edit dialog ===== */}
            <Dialog
                open={openDialog}
                onClose={() => { setOpenDialog(false); setEditing(null); resetForm(); }}
                maxWidth="sm"
                fullWidth
                fullScreen={isMobile}
                PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3 } }}
            >
                <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                    {editing ? 'Edit Expense' : 'Add Expense'}
                    {isMobile && (
                        <IconButton onClick={() => { setOpenDialog(false); setEditing(null); resetForm(); }}>
                            <Clear />
                        </IconButton>
                    )}
                </DialogTitle>
                <DialogContent dividers>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <Grid container spacing={2}>
                            <Grid item xs={12} sm={6}>
                                <TextField
                                    label="Date *"
                                    type="date"
                                    value={formData.expense_date}
                                    onChange={(e) => setFormData({ ...formData, expense_date: e.target.value })}
                                    fullWidth
                                    InputLabelProps={{ shrink: true }}
                                    error={!!formErrors.expense_date}
                                    helperText={formErrors.expense_date}
                                />
                            </Grid>
                            <Grid item xs={12} sm={6}>
                                <FormControl fullWidth>
                                    <InputLabel>Category *</InputLabel>
                                    <Select
                                        value={formData.category}
                                        label="Category *"
                                        onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                                    >
                                        {CATEGORIES.map((c) => (
                                            <MenuItem key={c} value={c}>{c}</MenuItem>
                                        ))}
                                    </Select>
                                </FormControl>
                            </Grid>
                        </Grid>

                        <TextField
                            label="Amount (Nu.) *"
                            type="number"
                            value={formData.amount}
                            onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                            fullWidth
                            error={!!formErrors.amount}
                            helperText={formErrors.amount}
                            InputProps={{
                                startAdornment: <InputAdornment position="start">Nu.</InputAdornment>,
                            }}
                        />

                        <TextField
                            label="Vendor / Payee"
                            value={formData.vendor}
                            onChange={(e) => setFormData({ ...formData, vendor: e.target.value })}
                            fullWidth
                            placeholder="e.g., Bhutan Telecom"
                        />

                        <TextField
                            label="Description"
                            value={formData.description}
                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                            fullWidth
                            multiline
                            rows={2}
                        />

                        <Grid container spacing={2}>
                            <Grid item xs={12} sm={6}>
                                <FormControl fullWidth>
                                    <InputLabel>Payment Method</InputLabel>
                                    <Select
                                        value={formData.payment_method}
                                        label="Payment Method"
                                        onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
                                    >
                                        <MenuItem value="">—</MenuItem>
                                        <MenuItem value="cash">Cash</MenuItem>
                                        <MenuItem value="bank">Bank Transfer</MenuItem>
                                        <MenuItem value="online">Online</MenuItem>
                                        <MenuItem value="cheque">Cheque</MenuItem>
                                        <MenuItem value="credit">Credit</MenuItem>
                                    </Select>
                                </FormControl>
                            </Grid>
                            <Grid item xs={12} sm={6}>
                                <TextField
                                    label="Reference / Cheque #"
                                    value={formData.payment_reference}
                                    onChange={(e) => setFormData({ ...formData, payment_reference: e.target.value })}
                                    fullWidth
                                />
                            </Grid>
                        </Grid>

                        <Grid container spacing={2}>
                            <Grid item xs={12} sm={6}>
                                <FormControl fullWidth>
                                    <InputLabel>Status</InputLabel>
                                    <Select
                                        value={formData.status}
                                        label="Status"
                                        onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                                    >
                                        <MenuItem value="paid">Paid</MenuItem>
                                        <MenuItem value="pending">Pending</MenuItem>
                                        <MenuItem value="cancelled">Cancelled</MenuItem>
                                    </Select>
                                </FormControl>
                            </Grid>
                            <Grid item xs={12} sm={6}>
                                <TextField
                                    label="Paid Date"
                                    type="date"
                                    value={formData.paid_date}
                                    onChange={(e) => setFormData({ ...formData, paid_date: e.target.value })}
                                    fullWidth
                                    InputLabelProps={{ shrink: true }}
                                />
                            </Grid>
                        </Grid>
                    </Box>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button
                        onClick={() => { setOpenDialog(false); setEditing(null); resetForm(); }}
                        sx={{ textTransform: 'none' }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handleSubmit}
                        disabled={saving}
                        startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                    >
                        {saving ? 'Saving...' : (editing ? 'Update' : 'Add')}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}

export default Expenses;