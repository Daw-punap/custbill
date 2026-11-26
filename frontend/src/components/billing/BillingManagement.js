import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import {
    Box, Typography, Paper, Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, Button, Chip, IconButton, Dialog,
    DialogTitle, DialogContent, DialogActions, Select, MenuItem,
    FormControl, InputLabel, CircularProgress, Alert, AppBar, Toolbar,
    Tooltip, TablePagination, TextField, InputAdornment, Checkbox,
    useMediaQuery, Stack, Divider, Avatar
} from '@mui/material';
import {
    Payment, CheckCircle, Cancel, ArrowBack, Router,
    Speed, Edit, Delete, Check, Close, Pending as PendingIcon,
    Search, Clear, Menu as MenuIcon,
    Receipt as ReceiptIcon
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import { useNavigate } from 'react-router-dom';

const API_URL = process.env.REACT_APP_API_URL || '/api';

function BillingManagement() {
    const navigate = useNavigate();
    const isMobile = useMediaQuery('(max-width:900px)');

    const [customers, setCustomers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [pushLoading, setPushLoading] = useState({});

    // ---- Pagination ----
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(25);

    // ---- Search ----
    const [search, setSearch] = useState('');

    // ---- Bulk selection ----
    const [selectedCustomers, setSelectedCustomers] = useState([]);
    const [bulkStatus, setBulkStatus] = useState('');
    const [openBulkDialog, setOpenBulkDialog] = useState(false);

    // ---- Single payment dialog ----
    const [paymentDialog, setPaymentDialog] = useState(false);
    const [selectedCustomer, setSelectedCustomer] = useState(null);
    const [newStatus, setNewStatus] = useState('');
    const [saving, setSaving] = useState(false);

    // ---- Bulk invoice generation ----
    const [bulkInvoiceOpen, setBulkInvoiceOpen] = useState(false);
    const [bulkInvoiceRunning, setBulkInvoiceRunning] = useState(false);
    const [bulkInvoiceResult, setBulkInvoiceResult] = useState(null);

    useEffect(() => {
        fetchCustomers();
    }, []);

    const fetchCustomers = async () => {
        try {
            setLoading(true);
            const token = localStorage.getItem('token');
            if (!token) {
                navigate('/login');
                return;
            }
            const response = await axios.get(`${API_URL}/customers`, {
                params: { per_page: 5000 },
                headers: { Authorization: `Bearer ${token}` }
            });
            setCustomers(response.data.customers || []);
        } catch (error) {
            console.error('Fetch error:', error);
            if (error.response?.status === 401) {
                localStorage.removeItem('token');
                navigate('/login');
                toast.error('Session expired. Please login again.');
            } else {
                toast.error('Failed to load customers');
            }
        } finally {
            setLoading(false);
        }
    };

    // ---- Client-side search filter ----
    const filteredCustomers = useMemo(() => {
        if (!search.trim()) return customers;
        const q = search.toLowerCase();
        return customers.filter((c) =>
            (c.customer_name || '').toLowerCase().includes(q) ||
            (c.customer_id || '').toLowerCase().includes(q) ||
            (c.ip_address || '').toLowerCase().includes(q) ||
            (c.package || '').toLowerCase().includes(q)
        );
    }, [customers, search]);

    useEffect(() => {
        setPage(0);
    }, [search, rowsPerPage]);

    const paginatedCustomers = useMemo(() => {
        const start = page * rowsPerPage;
        return filteredCustomers.slice(start, start + rowsPerPage);
    }, [filteredCustomers, page, rowsPerPage]);

    const handlePushToRouter = async (customer) => {
        try {
            const token = localStorage.getItem('token');
            setPushLoading(prev => ({ ...prev, [customer.id]: true }));

            let action = '';
            let actionMessage = '';
            let actionEmoji = '';

            if (customer.payment_status === 'paid') {
                action = 'enable';
                actionMessage = 'enabling VLAN (PAID)';
                actionEmoji = '🟢';
            } else if (customer.payment_status === 'no') {
                action = 'disable';
                actionMessage = 'disabling VLAN (NO)';
                actionEmoji = '🔴';
            } else if (customer.payment_status === 'pending') {
                const today = new Date();
                const dueDate = customer.due_date ? new Date(customer.due_date) : null;
                if (dueDate && dueDate < today) {
                    action = 'disable';
                    actionMessage = 'disabling VLAN (PENDING - due date passed)';
                    actionEmoji = '🟡';
                } else {
                    toast.info(`ℹ️ ${customer.customer_name} is PENDING, no action needed`);
                    setPushLoading(prev => ({ ...prev, [customer.id]: false }));
                    return;
                }
            } else {
                toast.warning(`⚠️ Unknown payment status: ${customer.payment_status}`);
                setPushLoading(prev => ({ ...prev, [customer.id]: false }));
                return;
            }

            toast.info(`⏳ ${actionEmoji} ${actionMessage} for ${customer.customer_name}...`, { autoClose: false });

            const response = await axios.post(`${API_URL}/router/push-customer`, {
                customer_id: customer.id
            }, {
                headers: { Authorization: `Bearer ${token}` }
            });

            toast.dismiss();

            if (response.data.success) {
                toast.success(`✅ ${customer.customer_name}: ${actionMessage} successfully!`);
            } else if (response.data.message) {
                toast.info(`ℹ️ ${customer.customer_name}: ${response.data.message}`);
            } else {
                toast.warning(`⚠️ ${customer.customer_name}: ${response.data.message || 'Action completed with warnings'}`);
            }

            fetchCustomers();
        } catch (error) {
            toast.dismiss();
            console.error('Push error:', error);
            const errorMsg = error.response?.data?.error || 'Failed to apply billing rules';
            toast.error(`❌ ${errorMsg}`);
        } finally {
            setPushLoading(prev => ({ ...prev, [customer.id]: false }));
        }
    };

    const handlePaymentUpdate = async (customerId, status) => {
        try {
            setSaving(true);
            const token = localStorage.getItem('token');
            await axios.post(`${API_URL}/billing/update-payment`, {
                customer_id: customerId,
                payment_status: status
            }, { headers: { Authorization: `Bearer ${token}` } });
            toast.success(`Payment status updated to ${status}`);
            fetchCustomers();
            setPaymentDialog(false);
            setSelectedCustomer(null);
        } catch (error) {
            toast.error('Failed to update payment status');
        } finally {
            setSaving(false);
        }
    };

    const handleBulkUpdate = async () => {
        if (!bulkStatus || selectedCustomers.length === 0) {
            toast.warning('Select customers and status');
            return;
        }
        try {
            setSaving(true);
            const token = localStorage.getItem('token');
            await axios.post(`${API_URL}/billing/bulk-update`, {
                customer_ids: selectedCustomers,
                payment_status: bulkStatus
            }, { headers: { Authorization: `Bearer ${token}` } });
            toast.success(`Updated ${selectedCustomers.length} customers`);
            setSelectedCustomers([]);
            setOpenBulkDialog(false);
            setBulkStatus('');
            fetchCustomers();
        } catch (error) {
            toast.error('Bulk update failed');
        } finally {
            setSaving(false);
        }
    };
    
    //----bulk invoice email----
    const handleSendBulkInvoices = async () => {
        const today = new Date();
        const y = today.getFullYear();
        const m = today.getMonth() + 1;
        if (!window.confirm(`Send all unpaid invoices for ${m}/${y}?`)) return;
        try {
            setBulkInvoiceRunning(true);
            const token = localStorage.getItem('token');
            const r = await axios.post(
                `${API_URL}/invoices/send-bulk`,
                { year: y, month: m, statuses: ['unpaid'] },
                { headers: { Authorization: `Bearer ${token}` }, timeout: 10 * 60 * 1000 }
            );
            toast.success(`Sent ${r.data.sent}, failed ${r.data.failed}, skipped ${r.data.skipped}`);
        } catch (e) {
            toast.error(e.response?.data?.error || 'Bulk send failed');
        } finally {
            setBulkInvoiceRunning(false);
        }
    };
    // ---- Bulk invoice generation ----
    const handleBulkGenerateInvoices = async () => {
        if (!window.confirm('Generate monthly invoices for ALL active customers? Existing invoices for this month will be skipped.')) return;
        try {
            setBulkInvoiceRunning(true);
            const token = localStorage.getItem('token');
            const r = await axios.post(`${API_URL}/invoices/generate-bulk`, {},
                { headers: { Authorization: `Bearer ${token}` } });
            setBulkInvoiceResult(r.data);
            if (r.data.generated > 0) {
                toast.success(`Generated ${r.data.generated} invoice(s)`);
            } else {
                toast.info('No new invoices were generated');
            }
        } catch (e) {
            toast.error(e.response?.data?.error || 'Bulk generation failed');
        } finally {
            setBulkInvoiceRunning(false);
        }
    };

    const getStatusChip = (status) => {
        const colors = { paid: 'success', no: 'error', pending: 'warning' };
        const icons = {
            paid: <Check fontSize="small" />,
            no: <Close fontSize="small" />,
            pending: <PendingIcon fontSize="small" />
        };
        return (
            <Chip
                label={status ? status.toUpperCase() : 'PENDING'}
                color={colors[status] || 'default'}
                size="small"
                icon={icons[status] || null}
                sx={{ fontWeight: 600, fontSize: '0.7rem', letterSpacing: 0.3 }}
            />
        );
    };

    const getPushButtonColor = (status) => {
        if (status === 'paid') return 'success';
        if (status === 'no') return 'error';
        return 'warning';
    };

    const getPushButtonTooltip = (status) => {
        if (status === 'paid') return 'Push billing rule: Enable VLAN (PAID)';
        if (status === 'no') return 'Push billing rule: Disable VLAN (NO)';
        return 'Push billing rule: Disable VLAN (Pending - due date passed)';
    };

    // ---- Selection helpers ----
    const allOnPageSelected =
        paginatedCustomers.length > 0 &&
        paginatedCustomers.every((c) => selectedCustomers.includes(c.id));

    const toggleAllOnPage = () => {
        if (allOnPageSelected) {
            const pageIds = paginatedCustomers.map((c) => c.id);
            setSelectedCustomers(selectedCustomers.filter((id) => !pageIds.includes(id)));
        } else {
            const newIds = new Set(selectedCustomers);
            paginatedCustomers.forEach((c) => newIds.add(c.id));
            setSelectedCustomers(Array.from(newIds));
        }
    };

    const toggleOne = (id) => {
        if (selectedCustomers.includes(id)) {
            setSelectedCustomers(selectedCustomers.filter((x) => x !== id));
        } else {
            setSelectedCustomers([...selectedCustomers, id]);
        }
    };

    return (
        <Box sx={{ minHeight: '100vh', bgcolor: '#f5f7fa' }}>
            <AppBar
                position="static"
                elevation={0}
                sx={{
                    background: 'linear-gradient(90deg, #1565c0 0%, #1976d2 100%)',
                    boxShadow: '0 2px 12px rgba(21, 101, 192, 0.25)'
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
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                        }}
                    >
                        Billing Management
                    </Typography>

                    <Button
                        color="inherit"
                        startIcon={<ReceiptIcon />}
                        onClick={() => { setBulkInvoiceResult(null); setBulkInvoiceOpen(true); }}
                        sx={{
                            borderRadius: 2,
                            textTransform: 'none',
                            mx: 0.5,
                            '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' }
                        }}
                    >
                        {isMobile ? 'Bills' : 'Generate Bills'}
                    </Button>

                    <Button
                        color="inherit"
                        startIcon={<Payment />}
                        onClick={() => setOpenBulkDialog(true)}
                        disabled={selectedCustomers.length === 0}
                        sx={{
                            borderRadius: 2,
                            textTransform: 'none',
                            mx: 0.5,
                            '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' }
                        }}
                    >
                        Bulk {selectedCustomers.length > 0 ? `(${selectedCustomers.length})` : ''}
                    </Button>
                    
                </Toolbar>
            </AppBar>

            <Box sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
                {selectedCustomers.length > 0 && (
                    <Alert
                        severity="info"
                        sx={{ mb: 2, borderRadius: 2 }}
                        action={
                            <Button
                                color="inherit"
                                size="small"
                                onClick={() => setSelectedCustomers([])}
                                sx={{ textTransform: 'none' }}
                            >
                                Clear
                            </Button>
                        }
                    >
                        Selected {selectedCustomers.length} customer{selectedCustomers.length !== 1 ? 's' : ''} for bulk update
                    </Alert>
                )}

                <Paper sx={{ mb: 2, p: 2, borderRadius: 3, boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
                    <TextField
                        placeholder="Search customers by name, VLAN, IP, or package..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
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
                                    <IconButton size="small" onClick={() => setSearch('')}>
                                        <Clear fontSize="small" />
                                    </IconButton>
                                </InputAdornment>
                            ),
                            sx: { borderRadius: 2, bgcolor: '#fff' }
                        }}
                    />
                    <Typography variant="caption" color="textSecondary" sx={{ display: 'block', mt: 1 }}>
                        Showing {filteredCustomers.length} of {customers.length} customers
                        {search && ` (filtered by "${search}")`}
                    </Typography>
                </Paper>

                {isMobile ? (
                    <Box>
                        {loading ? (
                            <Box sx={{ textAlign: 'center', py: 6 }}>
                                <CircularProgress />
                            </Box>
                        ) : paginatedCustomers.length === 0 ? (
                            <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
                                <Typography color="textSecondary">
                                    {search ? 'No matches for your search' : 'No customers'}
                                </Typography>
                            </Paper>
                        ) : (
                            <>
                                <Paper
                                    sx={{
                                        p: 1.5,
                                        mb: 2,
                                        borderRadius: 2,
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 1
                                    }}
                                >
                                    <Checkbox
                                        checked={allOnPageSelected}
                                        indeterminate={
                                            !allOnPageSelected &&
                                            paginatedCustomers.some((c) => selectedCustomers.includes(c.id))
                                        }
                                        onChange={toggleAllOnPage}
                                    />
                                    <Typography variant="body2" color="textSecondary">
                                        Select all on this page
                                    </Typography>
                                </Paper>

                                <Stack spacing={1.5}>
                                    {paginatedCustomers.map((customer) => (
                                        <Paper
                                            key={customer.id}
                                            sx={{
                                                p: 2,
                                                borderRadius: 2,
                                                border: '1px solid #eaeef2',
                                                bgcolor: selectedCustomers.includes(customer.id)
                                                    ? '#eef4ff'
                                                    : '#fff',
                                                transition: 'all 0.15s'
                                            }}
                                        >
                                            <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
                                                <Checkbox
                                                    checked={selectedCustomers.includes(customer.id)}
                                                    onChange={() => toggleOne(customer.id)}
                                                    sx={{ p: 0.5, mt: -0.5 }}
                                                />
                                                <Box sx={{ flex: 1, minWidth: 0 }}>
                                                    <Box
                                                        sx={{
                                                            display: 'flex',
                                                            justifyContent: 'space-between',
                                                            alignItems: 'flex-start',
                                                            gap: 1,
                                                            mb: 1
                                                        }}
                                                    >
                                                        <Box sx={{ minWidth: 0, flex: 1 }}>
                                                            <Typography
                                                                variant="subtitle1"
                                                                sx={{ fontWeight: 600, lineHeight: 1.2 }}
                                                                noWrap
                                                            >
                                                                {customer.customer_name}
                                                            </Typography>
                                                            <Typography
                                                                variant="caption"
                                                                color="textSecondary"
                                                                sx={{ fontFamily: 'monospace', fontSize: '0.7rem' }}
                                                            >
                                                                {customer.customer_id}
                                                            </Typography>
                                                        </Box>
                                                        {getStatusChip(customer.payment_status)}
                                                    </Box>

                                                    <Box
                                                        sx={{
                                                            display: 'flex',
                                                            gap: 2,
                                                            mb: 1.5,
                                                            flexWrap: 'wrap'
                                                        }}
                                                    >
                                                        <Box>
                                                            <Typography variant="caption" color="textSecondary" sx={{ fontSize: '0.7rem' }}>
                                                                Package
                                                            </Typography>
                                                            <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                                                {customer.package || '—'}
                                                            </Typography>
                                                        </Box>
                                                        <Box>
                                                            <Typography variant="caption" color="textSecondary" sx={{ fontSize: '0.7rem' }}>
                                                                Due Date
                                                            </Typography>
                                                            <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                                                {customer.due_date
                                                                    ? new Date(customer.due_date).toLocaleDateString()
                                                                    : '—'}
                                                            </Typography>
                                                        </Box>
                                                    </Box>

                                                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                                                        <Button
                                                            size="small"
                                                            variant="outlined"
                                                            startIcon={<Router fontSize="small" />}
                                                            onClick={() => handlePushToRouter(customer)}
                                                            disabled={pushLoading[customer.id]}
                                                            sx={{
                                                                borderRadius: 2,
                                                                textTransform: 'none',
                                                                fontSize: '0.75rem'
                                                            }}
                                                        >
                                                            {pushLoading[customer.id] ? 'Pushing...' : 'Push'}
                                                        </Button>
                                                        <Button
                                                            size="small"
                                                            variant="outlined"
                                                            startIcon={<Payment fontSize="small" />}
                                                            onClick={() => {
                                                                setSelectedCustomer(customer);
                                                                setNewStatus(customer.payment_status || 'pending');
                                                                setPaymentDialog(true);
                                                            }}
                                                            sx={{
                                                                borderRadius: 2,
                                                                textTransform: 'none',
                                                                fontSize: '0.75rem'
                                                            }}
                                                        >
                                                            Update
                                                        </Button>
                                                    </Stack>
                                                </Box>
                                            </Box>
                                        </Paper>
                                    ))}
                                </Stack>
                            </>
                        )}

                        <Paper sx={{ mt: 2, borderRadius: 3, overflow: 'hidden' }}>
                            <TablePagination
                                component="div"
                                count={filteredCustomers.length}
                                page={page}
                                onPageChange={(e, p) => setPage(p)}
                                rowsPerPage={rowsPerPage}
                                onRowsPerPageChange={(e) => {
                                    setRowsPerPage(parseInt(e.target.value, 10));
                                    setPage(0);
                                }}
                                rowsPerPageOptions={[10, 25, 50, 100]}
                                sx={{ '.MuiTablePagination-toolbar': { flexWrap: 'wrap' } }}
                            />
                        </Paper>
                    </Box>
                ) : (
                    <Paper sx={{ borderRadius: 3, overflow: 'hidden', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
                        <TableContainer>
                            <Table>
                                <TableHead>
                                    <TableRow>
                                        <TableCell padding="checkbox" sx={{ bgcolor: '#eef2f7' }}>
                                            <Checkbox
                                                checked={allOnPageSelected}
                                                indeterminate={
                                                    !allOnPageSelected &&
                                                    paginatedCustomers.some((c) => selectedCustomers.includes(c.id))
                                                }
                                                onChange={toggleAllOnPage}
                                            />
                                        </TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Customer</TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Customer ID</TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Package</TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Payment Status</TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Due Date</TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Actions</TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {loading ? (
                                        <TableRow>
                                            <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                                                <CircularProgress />
                                            </TableCell>
                                        </TableRow>
                                    ) : paginatedCustomers.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                                                <Typography color="textSecondary">
                                                    {search ? 'No matches for your search' : 'No customers'}
                                                </Typography>
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        paginatedCustomers.map((customer) => (
                                            <TableRow
                                                key={customer.id}
                                                hover
                                                selected={selectedCustomers.includes(customer.id)}
                                            >
                                                <TableCell padding="checkbox">
                                                    <Checkbox
                                                        checked={selectedCustomers.includes(customer.id)}
                                                        onChange={() => toggleOne(customer.id)}
                                                    />
                                                </TableCell>
                                                <TableCell sx={{ fontWeight: 500 }}>{customer.customer_name}</TableCell>
                                                <TableCell>
                                                    <Chip
                                                        label={customer.customer_id}
                                                        size="small"
                                                        variant="outlined"
                                                        sx={{ fontSize: '0.7rem', fontFamily: 'monospace' }}
                                                    />
                                                </TableCell>
                                                <TableCell>{customer.package || '—'}</TableCell>
                                                <TableCell>{getStatusChip(customer.payment_status)}</TableCell>
                                                <TableCell>
                                                    {customer.due_date
                                                        ? new Date(customer.due_date).toLocaleDateString()
                                                        : '—'}
                                                </TableCell>
                                                <TableCell>
                                                    <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                                                        <Tooltip title={getPushButtonTooltip(customer.payment_status)}>
                                                            <IconButton
                                                                size="small"
                                                                color={getPushButtonColor(customer.payment_status)}
                                                                onClick={() => handlePushToRouter(customer)}
                                                                disabled={pushLoading[customer.id]}
                                                            >
                                                                {pushLoading[customer.id] ? (
                                                                    <CircularProgress size={20} color="inherit" />
                                                                ) : (
                                                                    <Router />
                                                                )}
                                                            </IconButton>
                                                        </Tooltip>

                                                        <Tooltip title="Update Payment Status">
                                                            <IconButton
                                                                size="small"
                                                                color="primary"
                                                                onClick={() => {
                                                                    setSelectedCustomer(customer);
                                                                    setNewStatus(customer.payment_status);
                                                                    setPaymentDialog(true);
                                                                }}
                                                            >
                                                                <Payment />
                                                            </IconButton>
                                                        </Tooltip>

                                                        {customer.payment_status !== 'paid' && (
                                                            <Tooltip title="Mark as Paid">
                                                                <IconButton
                                                                    size="small"
                                                                    color="success"
                                                                    onClick={() => handlePaymentUpdate(customer.id, 'paid')}
                                                                >
                                                                    <CheckCircle />
                                                                </IconButton>
                                                            </Tooltip>
                                                        )}

                                                        {customer.payment_status !== 'no' && (
                                                            <Tooltip title="Mark as No">
                                                                <IconButton
                                                                    size="small"
                                                                    color="error"
                                                                    onClick={() => handlePaymentUpdate(customer.id, 'no')}
                                                                >
                                                                    <Cancel />
                                                                </IconButton>
                                                            </Tooltip>
                                                        )}
                                                    </Box>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </TableContainer>
                        <TablePagination
                            component="div"
                            count={filteredCustomers.length}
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
                )}
            </Box>

            {/* ============== Payment Update Dialog ============== */}
            <Dialog
                open={paymentDialog}
                onClose={() => setPaymentDialog(false)}
                maxWidth="xs"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 600 }}>Update Payment Status</DialogTitle>
                <DialogContent>
                    <Box sx={{ mt: 2 }}>
                        <Box
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 2,
                                p: 2,
                                bgcolor: '#f5f7fa',
                                borderRadius: 2,
                                mb: 2
                            }}
                        >
                            <Avatar sx={{ bgcolor: '#1976d2' }}>
                                <Payment />
                            </Avatar>
                            <Box sx={{ minWidth: 0 }}>
                                <Typography sx={{ fontWeight: 600 }} noWrap>
                                    {selectedCustomer?.customer_name}
                                </Typography>
                                <Typography variant="caption" color="textSecondary">
                                    VLAN: {selectedCustomer?.customer_id}
                                </Typography>
                            </Box>
                        </Box>

                        <FormControl fullWidth>
                            <InputLabel>Payment Status</InputLabel>
                            <Select
                                value={newStatus}
                                onChange={(e) => setNewStatus(e.target.value)}
                                label="Payment Status"
                                sx={{ borderRadius: 2 }}
                            >
                                <MenuItem value="pending">Pending</MenuItem>
                                <MenuItem value="paid">Paid</MenuItem>
                                <MenuItem value="no">No</MenuItem>
                            </Select>
                        </FormControl>
                    </Box>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button
                        onClick={() => setPaymentDialog(false)}
                        disabled={saving}
                        sx={{ textTransform: 'none' }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={() => {
                            if (selectedCustomer) {
                                handlePaymentUpdate(selectedCustomer.id, newStatus);
                            }
                        }}
                        disabled={saving}
                        startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <Payment />}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                    >
                        {saving ? 'Saving...' : 'Update'}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ============== Bulk Update Dialog ============== */}
            <Dialog
                open={openBulkDialog}
                onClose={() => setOpenBulkDialog(false)}
                maxWidth="xs"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 600 }}>Bulk Update Payment Status</DialogTitle>
                <DialogContent>
                    <Box sx={{ mt: 2 }}>
                        <Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>
                            Updating <strong>{selectedCustomers.length}</strong> customer
                            {selectedCustomers.length !== 1 ? 's' : ''}
                        </Alert>
                        <FormControl fullWidth>
                            <InputLabel>New Status</InputLabel>
                            <Select
                                value={bulkStatus}
                                onChange={(e) => setBulkStatus(e.target.value)}
                                label="New Status"
                                sx={{ borderRadius: 2 }}
                            >
                                <MenuItem value="paid">Paid</MenuItem>
                                <MenuItem value="no">No</MenuItem>
                                <MenuItem value="pending">Pending</MenuItem>
                            </Select>
                        </FormControl>
                    </Box>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button
                        onClick={() => setOpenBulkDialog(false)}
                        disabled={saving}
                        sx={{ textTransform: 'none' }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handleBulkUpdate}
                        disabled={!bulkStatus || saving}
                        startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                    >
                        {saving ? 'Updating...' : `Update ${selectedCustomers.length}`}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ============== Generate Monthly Invoices Dialog ============== */}
            <Dialog
                open={bulkInvoiceOpen}
                onClose={() => setBulkInvoiceOpen(false)}
                maxWidth="sm"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 600 }}>Generate Monthly Invoices</DialogTitle>
                <DialogContent dividers>
                    <Typography variant="body2" gutterBottom>
                        This will create a monthly invoice for every active customer with a linked package.
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 1.5 }}>
                        <strong>Skipped automatically:</strong>
                        <br />• Customers already invoiced this month
                        <br />• Customers without a linked package
                    </Typography>

                    {bulkInvoiceResult && (
                        <Box sx={{ mt: 2, p: 2, bgcolor: '#f5f7fa', borderRadius: 2 }}>
                            <Typography variant="subtitle2" gutterBottom>Last run result</Typography>
                            <Typography variant="body2">
                                Generated: <strong>{bulkInvoiceResult.generated}</strong>
                            </Typography>
                            <Typography variant="body2">
                                Skipped (already existed): <strong>{bulkInvoiceResult.skipped_existing}</strong>
                            </Typography>
                            <Typography variant="body2">
                                Errors: <strong>{bulkInvoiceResult.error_count}</strong>
                            </Typography>
                            {bulkInvoiceResult.errors_sample?.length > 0 && (
                                <>
                                    <Divider sx={{ my: 1 }} />
                                    <Typography variant="caption" color="textSecondary">
                                        First few errors:
                                    </Typography>
                                    <Box component="ul" sx={{ mt: 0.5, pl: 2 }}>
                                        {bulkInvoiceResult.errors_sample.slice(0, 5).map((err, i) => (
                                            <li key={i}>
                                                <Typography variant="caption">
                                                    {err.customer_name}: {err.error}
                                                </Typography>
                                            </li>
                                        ))}
                                    </Box>
                                </>
                            )}
                        </Box>
                    )}
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button
                        onClick={() => setBulkInvoiceOpen(false)}
                        disabled={bulkInvoiceRunning}
                        sx={{ textTransform: 'none' }}
                    >
                        Close
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handleBulkGenerateInvoices}
                        disabled={bulkInvoiceRunning}
                        startIcon={bulkInvoiceRunning
                            ? <CircularProgress size={16} color="inherit" />
                            : <ReceiptIcon />}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                    >
                        {bulkInvoiceRunning ? 'Generating...' : 'Generate Now'}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}

export default BillingManagement;