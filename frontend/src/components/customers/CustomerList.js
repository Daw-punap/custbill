import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
    Box, Typography, Paper, Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, TablePagination, TextField, Button, Chip,
    IconButton, Dialog, DialogTitle, DialogContent, DialogActions,
    MenuItem, CircularProgress, AppBar, Toolbar,
    Grid, Divider, Alert, Tooltip, InputAdornment, Stack,
    useMediaQuery, Menu,
    FormControl, InputLabel, Select,
    Checkbox, FormControlLabel,
} from '@mui/material';
import {
    MoreVert, Search, Clear,
    Edit, Delete, Add, ArrowBack, Download,
    Router, Sync, Speed,
    Receipt as ReceiptIcon
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import { useNavigate, useLocation } from 'react-router-dom';

const API_URL = process.env.REACT_APP_API_URL || '/api';

function CustomerList() {
    const navigate = useNavigate();
    const location = useLocation();
    const isMobile = useMediaQuery('(max-width:900px)');

    const [customers, setCustomers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [syncLoading, setSyncLoading] = useState(false);
    const [pushLoading, setPushLoading] = useState({});
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(25);
    const [total, setTotal] = useState(0);
    const [search, setSearch] = useState('');

    const [openDialog, setOpenDialog] = useState(false);
    const [editingCustomer, setEditingCustomer] = useState(null);
    const [interfaces, setInterfaces] = useState([
        'ether1', 'ether2', 'ether3', 'ether4', 'ether5',
        'ether6', 'ether7', 'ether8', 'ether9', 'ether10'
    ]);
    const [pushToRouterChecked, setPushToRouterChecked] = useState(true);
    const [loadingInterfaces, setLoadingInterfaces] = useState(false);

    const [formData, setFormData] = useState({
        customer_name: '',
        vlan_id: '',
        parent_interface: 'ether10',
        ip_subnet: '',
        bandwidth: '',
        mac_address: '',
        email: '',
        payment_status: 'pending'
    });
    const [formErrors, setFormErrors] = useState({});

    // Mobile "more actions" menu
    const [menuAnchor, setMenuAnchor] = useState(null);
    const [menuCustomer, setMenuCustomer] = useState(null);

    // Invoice (Generate Bill) dialog state
    const [billDialogOpen, setBillDialogOpen] = useState(false);
    const [billingCustomer, setBillingCustomer] = useState(null);
    const [billType, setBillType] = useState('monthly');
    const [otherCharges, setOtherCharges] = useState(0);
    const [otherReason, setOtherReason] = useState('');
    const [billNotes, setBillNotes] = useState('');
    const [billSaving, setBillSaving] = useState(false);

    useEffect(() => {
        fetchCustomers();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [page, rowsPerPage, search]);

    useEffect(() => {
        if (openDialog) {
            fetchRouterInterfaces();
        }
    }, [openDialog]);

    // Handle ?edit=<id> from URL
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const editId = params.get('edit');
        if (editId && customers.length > 0) {
            const customer = customers.find((c) => c.id === parseInt(editId, 10));
            if (customer) {
                setEditingCustomer(customer);
                setFormData({
                    customer_name: customer.customer_name || '',
                    vlan_id: customer.customer_id ? customer.customer_id.replace('vlan', '') : '',
                    parent_interface: 'ether10',
                    ip_subnet: customer.ip_address ? `${customer.ip_address}/30` : '',
                    bandwidth: customer.package || '',
                    mac_address: customer.mac_address || '',
                    email: customer.email || '',
                    payment_status: customer.payment_status || 'pending'
                });
                setPushToRouterChecked(true);
                setOpenDialog(true);
                navigate('/customers', { replace: true });
            }
        }
    }, [customers, location.search, navigate]);

    // ✅ NEW: Handle ?action=add from TopNav dropdown
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        if (params.get('action') === 'add') {
            resetForm();
            setOpenDialog(true);
            navigate('/customers', { replace: true });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.search, navigate]);

    const fetchCustomers = async () => {
        try {
            setLoading(true);
            const token = localStorage.getItem('token');
            if (!token) {
                navigate('/login');
                return;
            }
            const response = await axios.get(`${API_URL}/customers`, {
                params: {
                    page: page + 1,
                    per_page: rowsPerPage,
                    search: search || undefined
                },
                headers: { Authorization: `Bearer ${token}` }
            });
            setCustomers(response.data.customers || []);
            setTotal(response.data.total || 0);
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

    const fetchRouterInterfaces = async () => {
        try {
            setLoadingInterfaces(true);
            const token = localStorage.getItem('token');
            if (!token) {
                setInterfaces(['ether1', 'ether2', 'ether3', 'ether4', 'ether5', 'ether6', 'ether7', 'ether8', 'ether9', 'ether10']);
                setLoadingInterfaces(false);
                return;
            }
            const response = await axios.get(`${API_URL}/customers/router-interfaces`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (response.data.success && response.data.interfaces && response.data.interfaces.length > 0) {
                setInterfaces(response.data.interfaces);
            } else {
                setInterfaces(['ether1', 'ether2', 'ether3', 'ether4', 'ether5', 'ether6', 'ether7', 'ether8', 'ether9', 'ether10']);
            }
        } catch (error) {
            console.error('Error fetching interfaces:', error);
            setInterfaces(['ether1', 'ether2', 'ether3', 'ether4', 'ether5', 'ether6', 'ether7', 'ether8', 'ether9', 'ether10']);
        } finally {
            setLoadingInterfaces(false);
        }
    };

    const handleSync = async () => {
        try {
            setSyncLoading(true);
            const token = localStorage.getItem('token');
            toast.info('🔄 Syncing with router...', { autoClose: false });
            const response = await axios.post(`${API_URL}/router/sync`, {}, {
                headers: { Authorization: `Bearer ${token}` }
            });
            toast.dismiss();
            const data = response.data;
            toast.success(`✅ Sync completed! Added: ${data.added}, Updated: ${data.updated}, Disabled: ${data.disabled}, Enabled: ${data.enabled}`);
            fetchCustomers();
        } catch (error) {
            toast.dismiss();
            console.error('Sync error:', error);
            toast.error(error.response?.data?.error || 'Sync failed');
        } finally {
            setSyncLoading(false);
        }
    };

    const handlePushToRouter = async (customer) => {
        try {
            const token = localStorage.getItem('token');
            setPushLoading((prev) => ({ ...prev, [customer.id]: true }));

            let actionMessage = '';
            let actionEmoji = '';

            if (customer.payment_status === 'paid') {
                actionMessage = 'enabling VLAN (PAID)';
                actionEmoji = '🟢';
            } else if (customer.payment_status === 'no') {
                actionMessage = 'disabling VLAN (NO)';
                actionEmoji = '🔴';
            } else if (customer.payment_status === 'pending') {
                const today = new Date();
                const dueDate = customer.due_date ? new Date(customer.due_date) : null;
                if (dueDate && dueDate < today) {
                    actionMessage = 'disabling VLAN (PENDING - due date passed)';
                    actionEmoji = '🟡';
                } else {
                    toast.info(`ℹ️ ${customer.customer_name} is PENDING, no action needed`);
                    setPushLoading((prev) => ({ ...prev, [customer.id]: false }));
                    return;
                }
            } else {
                toast.warning(`⚠️ Unknown payment status: ${customer.payment_status}`);
                setPushLoading((prev) => ({ ...prev, [customer.id]: false }));
                return;
            }

            toast.info(`⏳ ${actionEmoji} ${actionMessage} for ${customer.customer_name}...`, { autoClose: false });
            const response = await axios.post(`${API_URL}/router/push-customer`, {
                customer_id: customer.id
            }, { headers: { Authorization: `Bearer ${token}` } });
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
            setPushLoading((prev) => ({ ...prev, [customer.id]: false }));
        }
    };

    const handleDelete = async (id) => {
        const customer = customers.find((c) => c.id === id);
        if (!customer) return;
        if (!window.confirm(`Delete customer "${customer.customer_name}" from both database and router?`)) return;

        try {
            const token = localStorage.getItem('token');
            toast.info(`⏳ Deleting ${customer.customer_name} from database and router...`, { autoClose: false });
            const response = await axios.delete(`${API_URL}/customers/${id}/delete-from-router`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            toast.dismiss();
            if (response.data.router_deleted) {
                toast.success(`✅ ${customer.customer_name} deleted from database and router successfully!`);
            } else {
                toast.warning(`⚠️ ${customer.customer_name} deleted from database but router deletion had issues: ${response.data.results?.router_error || 'Unknown error'}`);
            }
            fetchCustomers();
        } catch (error) {
            toast.dismiss();
            console.error('Delete error:', error);
            toast.error(error.response?.data?.error || 'Failed to delete customer');
        }
    };

    const handleUpdatePackage = async (customer) => {
        try {
            const token = localStorage.getItem('token');
            const newPackage = prompt(
                `Enter new bandwidth for ${customer.customer_name}:\nCurrent: ${customer.package || 'Not set'}\n\nFormat: upload/download (e.g., 5M/5M)`,
                customer.package || '5M/5M'
            );
            if (!newPackage) return;
            if (!newPackage.includes('/')) {
                toast.error('❌ Package must be in format: upload/download (e.g., 5M/5M)');
                return;
            }
            toast.info(`⏳ Updating package for ${customer.customer_name}...`, { autoClose: false });
            const response = await axios.put(
                `${API_URL}/customers/${customer.id}/update-package`,
                { package: newPackage },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            toast.dismiss();
            if (response.data.router_updated) {
                toast.success(`✅ ${customer.customer_name}: Package updated to ${newPackage} successfully!`);
            } else {
                toast.warning(`⚠️ ${customer.customer_name}: Package updated in database but router update had issues`);
            }
            fetchCustomers();
        } catch (error) {
            toast.dismiss();
            console.error('Update package error:', error);
            toast.error(error.response?.data?.error || 'Failed to update package');
        }
    };

    // ---------- Invoice handlers ----------
    const openBillDialog = (customer) => {
        setBillingCustomer(customer);
        setBillType('monthly');
        setOtherCharges(0);
        setOtherReason('');
        setBillNotes('');
        setBillDialogOpen(true);
    };

    const handleGenerateBill = async () => {
        if (!billingCustomer) return;
        try {
            setBillSaving(true);
            const token = localStorage.getItem('token');
            const r = await axios.post(
                `${API_URL}/invoices/generate/${billingCustomer.id}`,
                {
                    bill_type: billType,
                    other_charges: parseFloat(otherCharges) || 0,
                    other_reason: otherReason || null,
                    notes: billNotes || null,
                },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            toast.success(`Invoice ${r.data.invoice.invoice_number} generated`);
            setBillDialogOpen(false);

            // Open PDF in new tab
            const pdfResponse = await axios.get(
                `${API_URL}/invoices/${r.data.invoice.id}/pdf`,
                { headers: { Authorization: `Bearer ${token}` }, responseType: 'blob' }
            );
            const url = window.URL.createObjectURL(new Blob([pdfResponse.data]));
            window.open(url, '_blank');
        } catch (e) {
            toast.error(e.response?.data?.error || 'Failed to generate invoice');
        } finally {
            setBillSaving(false);
        }
    };

    // ---- CHANGED: stricter validation + VLAN uniqueness check ----
    const validateForm = () => {
        const errors = {};
        if (!formData.customer_name) errors.customer_name = 'Customer name is required';

        if (!formData.vlan_id) {
            errors.vlan_id = 'VLAN ID is required';
        } else if (parseInt(formData.vlan_id, 10) < 1 || parseInt(formData.vlan_id, 10) > 4094) {
            errors.vlan_id = 'VLAN ID must be between 1 and 4094';
        } else if (editingCustomer) {
            // Prevent changing to a VLAN that another customer already uses
            const newVlanName = `vlan${parseInt(formData.vlan_id, 10)}`;
            const clash = customers.find(
                (c) =>
                    c.id !== editingCustomer.id &&
                    c.customer_id &&
                    c.customer_id.toLowerCase() === newVlanName.toLowerCase()
            );
            if (clash) {
                errors.vlan_id = `VLAN ${newVlanName} is already used by ${clash.customer_name}`;
            }
        }

        if (!formData.parent_interface) errors.parent_interface = 'Parent interface is required';

        // Strict IPv4/prefix validation
        if (!formData.ip_subnet) {
            errors.ip_subnet = 'IP subnet is required';
        } else {
            const ipRegex = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/;
            const m = formData.ip_subnet.trim().match(ipRegex);
            if (!m) {
                errors.ip_subnet = 'Format must be IPv4/prefix, e.g. 10.90.90.13/30';
            } else {
                const octets = [m[1], m[2], m[3], m[4]].map(n => parseInt(n, 10));
                const prefix = parseInt(m[5], 10);
                if (octets.some(o => isNaN(o) || o < 0 || o > 255)) {
                    errors.ip_subnet = 'Each octet must be 0-255';
                } else if (prefix < 0 || prefix > 32) {
                    errors.ip_subnet = 'Prefix must be 0-32';
                }
            }
        }

        if (!formData.bandwidth) {
            errors.bandwidth = 'Bandwidth is required';
        } else if (!formData.bandwidth.includes('/')) {
            errors.bandwidth = 'Bandwidth must be in format: upload/download (e.g., 5M/5M)';
        }

        setFormErrors(errors);
        return Object.keys(errors).length === 0;
    };

    // ---- CHANGED: edit branch sends new_vlan_id + parent_interface ----
    const handleSubmit = async () => {
        try {
            if (!validateForm()) {
                toast.error('Please fix the errors in the form');
                return;
            }
            const token = localStorage.getItem('token');

            if (editingCustomer) {
                // Figure out whether VLAN ID changed
                const originalVlanId = editingCustomer.customer_id
                    ? editingCustomer.customer_id.replace('vlan', '')
                    : '';
                const vlanChanged =
                    String(formData.vlan_id) !== String(originalVlanId);

                const payload = {
                    customer_name: formData.customer_name,
                    ip_address: formData.ip_subnet ? formData.ip_subnet.split('/')[0] : '',
                    mac_address: formData.mac_address,
                    email: formData.email || null,
                    payment_status: formData.payment_status,
                    package: formData.bandwidth,
                    due_date: formData.due_date,
                    push_to_router: pushToRouterChecked,
                    // Always send parent_interface — backend ignores it if unchanged
                    parent_interface: formData.parent_interface,
                };

                // Only send new_vlan_id when it actually changed
                if (vlanChanged) {
                    payload.new_vlan_id = parseInt(formData.vlan_id, 10);
                }

                const response = await axios.put(
                    `${API_URL}/customers/${editingCustomer.id}`,
                    payload,
                    { headers: { Authorization: `Bearer ${token}` } }
                );

                // Show a per-action summary
                const routerResult = response.data?.router_result;
                const actions = routerResult?.actions || [];

                if (!pushToRouterChecked) {
                    toast.success('Customer updated (router not touched)');
                } else if (routerResult?.success) {
                    if (actions.length === 0) {
                        toast.success('Customer updated. Router already up-to-date.');
                    } else {
                        const summary = actions
                            .map(a => {
                                if (a.action === 'enable_vlan') return 'VLAN enabled';
                                if (a.action === 'disable_vlan') return 'VLAN disabled';
                                if (a.action === 'update_comment') return 'name updated';
                                if (a.action === 'update_queue') return 'bandwidth updated';
                                if (a.action === 'rename_vlan') return `VLAN renamed${a.new_vlan_name ? ' to ' + a.new_vlan_name : ''}`;
                                if (a.action === 'reparent_vlan') return `parent changed${a.new_parent ? ' to ' + a.new_parent : ''}`;
                                return a.action;
                            })
                            .join(', ');
                        toast.success(`Customer updated. Router: ${summary}`);
                    }
                } else if (routerResult?.error) {
                    toast.warning(`Customer updated. Router: ${routerResult.error}`);
                } else {
                    toast.success('Customer updated.');
                }
            } else {
                toast.info('⏳ Creating customer and configuring router...', { autoClose: false });
                const response = await axios.post(`${API_URL}/customers/create-with-router`, {
                    customer_name: formData.customer_name,
                    vlan_id: parseInt(formData.vlan_id, 10),
                    parent_interface: formData.parent_interface,
                    ip_subnet: formData.ip_subnet,
                    bandwidth: formData.bandwidth,
                    mac_address: formData.mac_address,
                    email: formData.email || null,
                    payment_status: formData.payment_status
                }, { headers: { Authorization: `Bearer ${token}` } });
                toast.dismiss();
                if (response.data.success) {
                    toast.success('✅ Customer created and router configured successfully!');
                } else {
                    toast.warning(`⚠️ ${response.data.message || 'Customer created with warnings'}`);
                }
            }
            setOpenDialog(false);
            setEditingCustomer(null);
            resetForm();
            fetchCustomers();
        } catch (error) {
            toast.dismiss();
            console.error('Submit error:', error);
            toast.error(error.response?.data?.error || 'Operation failed');
        }
    };

    const handleExportExcel = async () => {
        try {
            const token = localStorage.getItem('token');
            toast.info('Generating Excel file...');
            const response = await axios.get(`${API_URL}/customers/export-excel`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                responseType: 'blob'
            });
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            const date = new Date().toISOString().slice(0, 10);
            link.setAttribute('download', `customers_${date}.xlsx`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
            toast.success('Excel file downloaded successfully!');
        } catch (error) {
            console.error('Export error:', error);
            toast.error('Failed to export customers');
        }
    };



    const getStatusChip = (status) => {
        const colors = { paid: 'success', no: 'error', pending: 'warning' };
        return (
            <Chip
                label={status ? status.toUpperCase() : 'PENDING'}
                color={colors[status] || 'default'}
                size="small"
                sx={{ fontWeight: 600, fontSize: '0.7rem', letterSpacing: 0.3 }}
            />
        );
    };

    const resetForm = () => {
        setFormData({
            customer_name: '',
            vlan_id: '',
            parent_interface: 'ether10',
            ip_subnet: '',
            bandwidth: '',
            mac_address: '',
            email: '',
            payment_status: 'pending'
        });
        setFormErrors({});
        setEditingCustomer(null);
        setPushToRouterChecked(true);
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

    const openEditDialog = (customer) => {
        setEditingCustomer(customer);
        setFormData({
            customer_name: customer.customer_name || '',
            vlan_id: customer.customer_id ? customer.customer_id.replace('vlan', '') : '',
            parent_interface: 'ether10',
            ip_subnet: customer.ip_address ? `${customer.ip_address}/30` : '',
            bandwidth: customer.package || '',
            mac_address: customer.mac_address || '',
            email: customer.email || '',
            payment_status: customer.payment_status || 'pending'
        });
        setPushToRouterChecked(true);
        setOpenDialog(true);
    };

    // Mobile "more" menu handlers
    const openMenu = (event, customer) => {
        setMenuAnchor(event.currentTarget);
        setMenuCustomer(customer);
    };
    const closeMenu = () => {
        setMenuAnchor(null);
        setMenuCustomer(null);
    };
    const menuAction = (fn) => {
        if (menuCustomer) fn(menuCustomer);
        closeMenu();
    };

    // Search caption
    const showingFrom = total === 0 ? 0 : page * rowsPerPage + 1;
    const showingTo = Math.min((page + 1) * rowsPerPage, total);

    return (
        <Box sx={{ minHeight: '100vh', bgcolor: '#f5f7fa' }}>
            {/* ============ AppBar ============ */}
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
                        Customer Management
                    </Typography>

                    {/* Desktop actions */}
                    <Box sx={{ display: { xs: 'none', md: 'flex' }, alignItems: 'center' }}>
                        <Button
                            color="inherit"
                            startIcon={syncLoading ? <CircularProgress size={18} color="inherit" /> : <Sync />}
                            onClick={handleSync}
                            disabled={syncLoading}
                            sx={{ borderRadius: 2, mx: 0.5, textTransform: 'none', '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' } }}
                        >
                            {syncLoading ? 'Syncing...' : 'Sync'}
                        </Button>
                        <Button
                            color="inherit"
                            startIcon={<Download />}
                            onClick={handleExportExcel}
                            sx={{ borderRadius: 2, mx: 0.5, textTransform: 'none', '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' } }}
                        >
                            Export
                        </Button>
                        <Button
                            color="inherit"
                            startIcon={<Add />}
                            onClick={() => { resetForm(); setOpenDialog(true); }}
                            sx={{ borderRadius: 2, mx: 0.5, textTransform: 'none', '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' } }}
                        >
                            Add
                        </Button>
                        
                    </Box>

                    {/* Mobile: sync + add icons */}
                    <IconButton
                        color="inherit"
                        onClick={handleSync}
                        disabled={syncLoading}
                        sx={{ display: { xs: 'flex', md: 'none' } }}
                    >
                        {syncLoading ? <CircularProgress size={20} color="inherit" /> : <Sync />}
                    </IconButton>
                    <IconButton
                        color="inherit"
                        onClick={() => { resetForm(); setOpenDialog(true); }}
                        sx={{ display: { xs: 'flex', md: 'none' } }}
                    >
                        <Add />
                    </IconButton>
                </Toolbar>
            </AppBar>

            <Box sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
                {/* Search bar */}
                <Paper sx={{ mb: 2, p: 2, borderRadius: 3, boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
                    <TextField
                        placeholder="Search customers by name, ID, or IP..."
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
                            sx: { borderRadius: 2, bgcolor: '#fff' }
                        }}
                    />
                    <Typography variant="caption" color="textSecondary" sx={{ display: 'block', mt: 1 }}>
                        {total === 0
                            ? 'No customers'
                            : `Showing ${showingFrom}–${showingTo} of ${total} customers${search ? ` (filtered by "${search}")` : ''}`}
                    </Typography>
                </Paper>

                {/* =========== Mobile: cards =========== */}
                {isMobile ? (
                    <Box>
                        {loading ? (
                            <Box sx={{ textAlign: 'center', py: 6 }}>
                                <CircularProgress />
                            </Box>
                        ) : customers.length === 0 ? (
                            <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
                                <Typography color="textSecondary">
                                    {search ? 'No matches for your search' : 'No customers found'}
                                </Typography>
                            </Paper>
                        ) : (
                            <Stack spacing={1.5}>
                                {customers.map((customer) => (
                                    <Paper
                                        key={customer.id}
                                        sx={{
                                            p: 2,
                                            borderRadius: 2,
                                            border: '1px solid #eaeef2',
                                            bgcolor: '#fff'
                                        }}
                                    >
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1, mb: 1.5 }}>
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

                                        <Grid container spacing={1.5} sx={{ mb: 1.5 }}>
                                            <Grid item xs={6}>
                                                <Typography variant="caption" color="textSecondary" sx={{ fontSize: '0.7rem' }}>
                                                    Package
                                                </Typography>
                                                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                                    {customer.package || '—'}
                                                </Typography>
                                            </Grid>
                                            <Grid item xs={6}>
                                                <Typography variant="caption" color="textSecondary" sx={{ fontSize: '0.7rem' }}>
                                                    Due Date
                                                </Typography>
                                                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                                    {customer.due_date ? new Date(customer.due_date).toLocaleDateString() : '—'}
                                                </Typography>
                                            </Grid>
                                        </Grid>

                                        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                                            <Button
                                                size="small"
                                                variant="outlined"
                                                color={getPushButtonColor(customer.payment_status)}
                                                startIcon={
                                                    pushLoading[customer.id]
                                                        ? <CircularProgress size={14} color="inherit" />
                                                        : <Router fontSize="small" />
                                                }
                                                onClick={() => handlePushToRouter(customer)}
                                                disabled={pushLoading[customer.id]}
                                                sx={{ borderRadius: 2, textTransform: 'none', fontSize: '0.75rem', flexGrow: 1 }}
                                            >
                                                {pushLoading[customer.id] ? 'Pushing...' : 'Push'}
                                            </Button>
                                            <Button
                                                size="small"
                                                variant="outlined"
                                                startIcon={<Edit fontSize="small" />}
                                                onClick={() => openEditDialog(customer)}
                                                sx={{ borderRadius: 2, textTransform: 'none', fontSize: '0.75rem', flexGrow: 1 }}
                                            >
                                                Edit
                                            </Button>
                                            <IconButton
                                                size="small"
                                                onClick={(e) => openMenu(e, customer)}
                                                sx={{ border: '1px solid #eaeef2', borderRadius: 2 }}
                                            >
                                                <MoreVert fontSize="small" />
                                            </IconButton>
                                        </Stack>
                                    </Paper>
                                ))}
                            </Stack>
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
                                sx={{ '.MuiTablePagination-toolbar': { flexWrap: 'wrap' } }}
                            />
                        </Paper>
                    </Box>
                ) : (
                    /* =========== Desktop: table =========== */
                    <Paper sx={{ borderRadius: 3, overflow: 'hidden', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
                        <TableContainer>
                            <Table>
                                <TableHead>
                                    <TableRow>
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
                                            <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                                                <CircularProgress />
                                            </TableCell>
                                        </TableRow>
                                    ) : customers.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                                                <Typography color="textSecondary">
                                                    {search ? 'No matches for your search' : 'No customers found'}
                                                </Typography>
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        customers.map((customer) => (
                                            <TableRow key={customer.id} hover>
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
                                                    {customer.due_date ? new Date(customer.due_date).toLocaleDateString() : '—'}
                                                </TableCell>
                                                <TableCell>
                                                    <Box sx={{ display: 'flex', gap: 0.5 }}>
                                                        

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

                                                        <Tooltip title="Edit Customer">
                                                            <IconButton size="small" onClick={() => openEditDialog(customer)}>
                                                                <Edit />
                                                            </IconButton>
                                                        </Tooltip>

                                                        <Tooltip title="Update Package/Bandwidth">
                                                            <IconButton
                                                                size="small"
                                                                color="primary"
                                                                onClick={() => handleUpdatePackage(customer)}
                                                            >
                                                                <Speed />
                                                            </IconButton>
                                                        </Tooltip>

                                                        <Tooltip title="Delete">
                                                            <IconButton
                                                                size="small"
                                                                color="error"
                                                                onClick={() => handleDelete(customer.id)}
                                                            >
                                                                <Delete />
                                                            </IconButton>
                                                        </Tooltip>
                                                    </Box>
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

            {/* =========== Mobile "more" menu =========== */}
            <Menu
                anchorEl={menuAnchor}
                open={Boolean(menuAnchor)}
                onClose={closeMenu}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                PaperProps={{ sx: { borderRadius: 2, minWidth: 220 } }}
            >
                
                <MenuItem onClick={() => menuAction(handleUpdatePackage)}>
                    <Speed fontSize="small" sx={{ mr: 1.5, color: '#1976d2' }} />
                    Update Package
                </MenuItem>
                <MenuItem onClick={() => menuAction((c) => handleDelete(c.id))}>
                    <Delete fontSize="small" sx={{ mr: 1.5, color: '#c62828' }} />
                    <Typography color="error">Delete from Router</Typography>
                </MenuItem>
            </Menu>

            {/* =========== Add/Edit Customer Dialog =========== */}
            <Dialog
                open={openDialog}
                onClose={() => { setOpenDialog(false); setEditingCustomer(null); resetForm(); }}
                maxWidth="md"
                fullWidth
                fullScreen={isMobile}
                PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3 } }}
            >
                <DialogTitle
                    sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontWeight: 600
                    }}
                >
                    <Box>
                        {editingCustomer ? 'Edit Customer' : 'Add New Customer'}
                        {!editingCustomer && (
                            <Typography variant="caption" color="textSecondary" display="block">
                                Fill in the details below to create a customer and configure the router
                            </Typography>
                        )}
                    </Box>
                    {isMobile && (
                        <IconButton onClick={() => { setOpenDialog(false); setEditingCustomer(null); resetForm(); }}>
                            <Clear />
                        </IconButton>
                    )}
                </DialogTitle>
                <DialogContent dividers>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {!editingCustomer && (
                            <Alert severity="info" sx={{ borderRadius: 2 }}>
                                <Typography variant="body2">
                                    <strong>Router Configuration Steps:</strong><br />
                                    1. Create VLAN interface on the router<br />
                                    2. Create IP address on the VLAN<br />
                                    3. Create Queue for bandwidth management
                                </Typography>
                            </Alert>
                        )}

                        <Divider>Customer Information</Divider>

                        <TextField
                            label="Customer Name *"
                            value={formData.customer_name}
                            onChange={(e) => setFormData({ ...formData, customer_name: e.target.value })}
                            fullWidth
                            required
                            error={!!formErrors.customer_name}
                            helperText={formErrors.customer_name || 'This will be used as comment on router'}
                        />

                        <Grid container spacing={2}>
                            <Grid item xs={12} sm={6}>
                                <TextField
                                    label="VLAN ID *"
                                    type="number"
                                    value={formData.vlan_id}
                                    onChange={(e) => setFormData({ ...formData, vlan_id: e.target.value })}
                                    fullWidth
                                    required
                                    error={!!formErrors.vlan_id}
                                    helperText={
                                        formErrors.vlan_id
                                            || (editingCustomer
                                                ? 'Changing this renames the VLAN on the router and updates all references'
                                                : 'e.g., 12, 13, 14 (1-4094)')
                                    }
                                    inputProps={{ min: 1, max: 4094 }}
                                />
                            </Grid>
                            <Grid item xs={12} sm={6}>
                                <TextField
                                    select
                                    label="Parent Interface *"
                                    value={formData.parent_interface}
                                    onChange={(e) => setFormData({ ...formData, parent_interface: e.target.value })}
                                    fullWidth
                                    required
                                    disabled={loadingInterfaces}
                                    error={!!formErrors.parent_interface}
                                    helperText={
                                        formErrors.parent_interface
                                            || (loadingInterfaces
                                                ? 'Loading interfaces...'
                                                : (editingCustomer
                                                    ? 'Changing this re-parents the VLAN on the router'
                                                    : 'Select the parent ethernet interface'))
                                    }
                                >
                                    {loadingInterfaces ? (
                                        <MenuItem disabled>Loading interfaces...</MenuItem>
                                    ) : interfaces.length > 0 ? (
                                        interfaces.map((iface) => (
                                            <MenuItem key={iface} value={iface}>{iface}</MenuItem>
                                        ))
                                    ) : (
                                        <MenuItem disabled>No interfaces found</MenuItem>
                                    )}
                                </TextField>
                            </Grid>
                        </Grid>

                        <Divider>Network Configuration</Divider>

                        <TextField
                            label="IP Subnet *"
                            value={formData.ip_subnet}
                            onChange={(e) => setFormData({ ...formData, ip_subnet: e.target.value })}
                            fullWidth
                            required
                            error={!!formErrors.ip_subnet}
                            helperText={formErrors.ip_subnet || 'e.g., 192.168.2.0/30'}
                            placeholder="192.168.2.0/30"
                        />

                        <TextField
                            label="Bandwidth (Package) *"
                            value={formData.bandwidth}
                            onChange={(e) => setFormData({ ...formData, bandwidth: e.target.value })}
                            fullWidth
                            required
                            error={!!formErrors.bandwidth}
                            helperText={formErrors.bandwidth || 'Format: Upload/Download (e.g., 5M/5M)'}
                            placeholder="e.g., 5M/5M, 10M/10M"
                        />

                        <Divider>Optional Settings</Divider>

                        <TextField
                            label="MAC Address"
                            value={formData.mac_address}
                            onChange={(e) => setFormData({ ...formData, mac_address: e.target.value })}
                            fullWidth
                            placeholder="e.g., 78:9A:18:E4:B6:0D"
                            helperText="Optional: Customer's MAC address"
                        />

                        <TextField
                            label="Email"
                            type="email"
                            value={formData.email}
                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                            fullWidth
                            placeholder="e.g., customer@example.com"
                            helperText="Optional: Used for emailing payment receipts"
                        />

                        <TextField
                            select
                            label="Payment Status"
                            value={formData.payment_status}
                            onChange={(e) => setFormData({ ...formData, payment_status: e.target.value })}
                            fullWidth
                        >
                            <MenuItem value="pending">Pending</MenuItem>
                            <MenuItem value="paid">Paid</MenuItem>
                            <MenuItem value="no">No</MenuItem>
                        </TextField>

                        {/* Only show the router push option when editing */}
                        {editingCustomer && (
                            <FormControlLabel
                                control={
                                    <Checkbox
                                        checked={pushToRouterChecked}
                                        onChange={(e) => setPushToRouterChecked(e.target.checked)}
                                        color="primary"
                                    />
                                }
                                label={
                                    <Box>
                                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                            Push changes to router
                                        </Typography>
                                        <Typography variant="caption" color="textSecondary">
                                            Update the VLAN on MikroTik to match this edit
                                            (payment status, name, package, VLAN, parent)
                                        </Typography>
                                    </Box>
                                }
                                sx={{ mt: 1, alignItems: 'flex-start' }}
                            />
                        )}
                    </Box>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button
                        onClick={() => { setOpenDialog(false); setEditingCustomer(null); resetForm(); }}
                        sx={{ textTransform: 'none' }}
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleSubmit}
                        variant="contained"
                        color="primary"
                        disabled={!formData.customer_name || !formData.vlan_id || !formData.ip_subnet || !formData.bandwidth}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                    >
                        {editingCustomer ? 'Update' : 'Create & Configure Router'}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* =========== Generate Bill Dialog =========== */}
            <Dialog
                open={billDialogOpen}
                onClose={() => setBillDialogOpen(false)}
                maxWidth="sm"
                fullWidth
                fullScreen={isMobile}
                PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3 } }}
            >
                <DialogTitle
                    sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontWeight: 600
                    }}
                >
                    Generate Invoice
                    {isMobile && (
                        <IconButton onClick={() => setBillDialogOpen(false)}>
                            <Clear />
                        </IconButton>
                    )}
                </DialogTitle>
                <DialogContent dividers>
                    <Stack spacing={2} sx={{ mt: 1 }}>
                        <Box sx={{ p: 2, bgcolor: '#f5f7fa', borderRadius: 2 }}>
                            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                                {billingCustomer?.customer_name}
                            </Typography>
                            <Typography variant="caption" color="textSecondary">
                                VLAN: {billingCustomer?.customer_id} · Package: {billingCustomer?.package || 'Not set'}
                            </Typography>
                        </Box>

                        <FormControl fullWidth>
                            <InputLabel>Bill Type</InputLabel>
                            <Select
                                value={billType}
                                label="Bill Type"
                                onChange={(e) => setBillType(e.target.value)}
                            >
                                <MenuItem value="monthly">Monthly (recurring)</MenuItem>
                                <MenuItem value="installation">Installation (first bill — includes Nu. 2,000 fee)</MenuItem>
                            </Select>
                        </FormControl>

                        <TextField
                            label="Other charges (Nu.)"
                            type="number"
                            fullWidth
                            value={otherCharges}
                            onChange={(e) => setOtherCharges(e.target.value)}
                            helperText="Positive for late fee / extra service, negative for discount. No GST applied."
                        />

                        <TextField
                            label="Reason for other charges"
                            fullWidth
                            value={otherReason}
                            onChange={(e) => setOtherReason(e.target.value)}
                            helperText='e.g. "Late fee" or "Festival discount"'
                        />

                        <TextField
                            label="Notes (optional)"
                            fullWidth
                            multiline
                            rows={2}
                            value={billNotes}
                            onChange={(e) => setBillNotes(e.target.value)}
                        />
                    </Stack>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button
                        onClick={() => setBillDialogOpen(false)}
                        disabled={billSaving}
                        sx={{ textTransform: 'none' }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handleGenerateBill}
                        disabled={billSaving}
                        startIcon={billSaving ? <CircularProgress size={16} color="inherit" /> : <ReceiptIcon />}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                    >
                        {billSaving ? 'Generating...' : 'Generate Invoice'}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}

export default CustomerList;