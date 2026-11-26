import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import {
    Grid, Paper, Typography, Box, Card, CardContent, Button,
    Dialog, DialogTitle, DialogContent, DialogActions,
    List, ListItem, ListItemText, Chip, CircularProgress, Divider,
    Select, MenuItem, FormControl, InputLabel, IconButton, Tooltip,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
    LinearProgress, Avatar, useTheme, alpha, useMediaQuery,
    Drawer, ListItemButton, TextField, InputAdornment, Stack
} from '@mui/material';
import {
    People, Warning, CheckCircle, Refresh, Logout, Sync, Done, Close,
    Pending, Edit, Payment, HourglassEmpty,
    Search, Clear, AttachMoney, TrendingUp, AssignmentLate, PersonAdd
} from '@mui/icons-material';
import {
    PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip,
    Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid
} from 'recharts';
import { toast } from 'react-toastify';
import { useNavigate } from 'react-router-dom';
import TopNav from '../common/TopNav';

const API_URL = process.env.REACT_APP_API_URL || '/api';

const PIE_COLORS = [
    '#1976d2', '#2e7d32', '#ed6c02', '#c62828', '#7b1fa2',
    '#0288d1', '#388e3c', '#f57c00', '#d32f2f', '#512da8',
    '#00838f', '#689f38'
];

function Dashboard() {
    const navigate = useNavigate();
    const theme = useTheme();
    const isMobile = useMediaQuery('(max-width:600px)');

    // ---- Stats ----
    const [stats, setStats] = useState({
        total_customers: 0,
        active_customers: 0,
        paid: 0,
        unpaid: 0,
        pending: 0
    });
    const [loading, setLoading] = useState(true);

    // ---- Dashboard analytics ----
    const [dashStats, setDashStats] = useState(null);
    const [dashLoading, setDashLoading] = useState(true);

    // ---- Sync ----
    const [syncLoading, setSyncLoading] = useState(false);
    const [syncResults, setSyncResults] = useState(null);
    const [openResultsDialog, setOpenResultsDialog] = useState(false);

    // ---- Customer list dialog ----
    const [listDialogOpen, setListDialogOpen] = useState(false);
    const [listFilter, setListFilter] = useState('all');
    const [listCustomers, setListCustomers] = useState([]);
    const [listLoading, setListLoading] = useState(false);
    const [listSearch, setListSearch] = useState('');

    // ---- Payment edit dialog ----
    const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
    const [selectedCustomer, setSelectedCustomer] = useState(null);
    const [newStatus, setNewStatus] = useState('');
    const [paymentSaving, setPaymentSaving] = useState(false);

    // ---- Mobile drawer ----
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    useEffect(() => {
        fetchStats();
        fetchDashboardStats();
    }, []);

    const fetchStats = async () => {
        try {
            setLoading(true);
            const token = localStorage.getItem('token');
            if (!token) {
                navigate('/login');
                return;
            }
            const response = await axios.get(`${API_URL}/isp/stats`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            setStats(response.data);
        } catch (error) {
            console.error('Stats error:', error);
            if (error.response?.status === 401) {
                localStorage.removeItem('token');
                navigate('/login');
                toast.error('Session expired. Please login again.');
            } else {
                toast.error('Failed to load statistics');
            }
        } finally {
            setLoading(false);
        }
    };

    const fetchDashboardStats = async () => {
        try {
            setDashLoading(true);
            const token = localStorage.getItem('token');
            const response = await axios.get(`${API_URL}/isp/dashboard-stats`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            setDashStats(response.data);
        } catch (error) {
            console.error('Dashboard stats error:', error);
        } finally {
            setDashLoading(false);
        }
    };

    const openCustomerList = async (filter) => {
        setListFilter(filter);
        setListSearch('');
        setListDialogOpen(true);
        setListCustomers([]);
        setListLoading(true);

        try {
            const token = localStorage.getItem('token');
            const response = await axios.get(
                `${API_URL}/isp/stats/customers`,
                {
                    params: { filter },
                    headers: { Authorization: `Bearer ${token}` }
                }
            );
            setListCustomers(response.data.customers || []);
        } catch (error) {
            console.error('List error:', error);
            toast.error('Failed to load customer list');
        } finally {
            setListLoading(false);
        }
    };

    const refreshOpenList = async () => {
        if (!listDialogOpen) return;
        try {
            const token = localStorage.getItem('token');
            const response = await axios.get(
                `${API_URL}/isp/stats/customers`,
                {
                    params: { filter: listFilter },
                    headers: { Authorization: `Bearer ${token}` }
                }
            );
            setListCustomers(response.data.customers || []);
        } catch (error) {
            console.error('List refresh error:', error);
        }
    };

    const openPaymentDialog = (customer) => {
        setSelectedCustomer(customer);
        setNewStatus(customer.payment_status || 'pending');
        setPaymentDialogOpen(true);
    };

    const handlePaymentUpdate = async () => {
        if (!selectedCustomer) return;
        try {
            setPaymentSaving(true);
            const token = localStorage.getItem('token');
            await axios.post(
                `${API_URL}/billing/update-payment`,
                {
                    customer_id: selectedCustomer.id,
                    payment_status: newStatus
                },
                { headers: { Authorization: `Bearer ${token}` } }
            );

            toast.success(`Updated ${selectedCustomer.customer_name} to ${newStatus.toUpperCase()}`);
            setPaymentDialogOpen(false);
            setSelectedCustomer(null);

            await refreshOpenList();
            await fetchStats();
            await fetchDashboardStats();
        } catch (error) {
            console.error('Payment update error:', error);
            toast.error(error.response?.data?.error || 'Failed to update payment status');
        } finally {
            setPaymentSaving(false);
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
            const data = response.data;
            toast.dismiss();
            toast.success(`✅ Sync completed! Updated: ${data.updated}, Disabled: ${data.disabled}, Enabled: ${data.enabled}`);
            setSyncResults(data);
            setOpenResultsDialog(true);
            fetchStats();
            fetchDashboardStats();
            await refreshOpenList();
        } catch (error) {
            toast.dismiss();
            console.error('Sync error:', error);
            const errorMsg = error.response?.data?.error || 'Sync failed. Please check router connection.';
            toast.error(`❌ ${errorMsg}`);
        } finally {
            setSyncLoading(false);
        }
    };

    const handleLogout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('isp_id');
        localStorage.removeItem('company_name');
        navigate('/login');
        toast.info('Logged out');
    };

    const getStatusChip = (status) => {
        if (!status) return <Chip label="N/A" size="small" />;
        const configs = {
            'paid': { color: 'success', icon: <Done />, label: 'Paid' },
            'no': { color: 'error', icon: <Close />, label: 'Not Paid' },
            'pending': { color: 'warning', icon: <Pending />, label: 'Pending' },
            'enabled': { color: 'success', icon: <Done />, label: 'Enabled' },
            'disabled': { color: 'error', icon: <Close />, label: 'Disabled' },
            'already_enabled': { color: 'info', label: 'Already Enabled' },
            'already_disabled': { color: 'info', label: 'Already Disabled' },
            'vlan_not_found': { color: 'error', label: 'VLAN Not Found' }
        };
        const config = configs[status] || { color: 'default', label: status };
        return (
            <Chip
                label={config.label}
                color={config.color}
                size="small"
                icon={config.icon || null}
                sx={{ fontWeight: 600, fontSize: '0.7rem', letterSpacing: 0.3 }}
            />
        );
    };

    const statCards = [
        {
            key: 'all',
            title: 'Total Customers',
            value: stats.total_customers,
            icon: <People sx={{ fontSize: 40 }} />,
            gradient: 'linear-gradient(135deg, #1976d2 0%, #42a5f5 100%)',
            shadow: 'rgba(25, 118, 210, 0.35)',
            subtitle: 'All registered'
        },
        {
            key: 'paid',
            title: 'Paid',
            value: stats.paid,
            icon: <CheckCircle sx={{ fontSize: 40 }} />,
            gradient: 'linear-gradient(135deg, #2e7d32 0%, #66bb6a 100%)',
            shadow: 'rgba(46, 125, 50, 0.35)',
            subtitle: 'Settled'
        },
        {
            key: 'unpaid',
            title: 'Unpaid',
            value: stats.unpaid,
            icon: <Warning sx={{ fontSize: 40 }} />,
            gradient: 'linear-gradient(135deg, #c62828 0%, #ef5350 100%)',
            shadow: 'rgba(198, 40, 40, 0.35)',
            subtitle: 'Not paid'
        },
        {
            key: 'pending',
            title: 'Pending',
            value: stats.pending,
            icon: <HourglassEmpty sx={{ fontSize: 40 }} />,
            gradient: 'linear-gradient(135deg, #ed6c02 0%, #ffa726 100%)',
            shadow: 'rgba(237, 108, 2, 0.35)',
            subtitle: 'Awaiting'
        }
    ];

    const companyName = localStorage.getItem('company_name') || 'ISP';

    const listDialogTitle = {
        all: 'All Customers',
        paid: 'Paid Customers',
        unpaid: 'Unpaid Customers',
        pending: 'Pending Customers'
    }[listFilter] || 'Customers';

    const totalStats = stats.total_customers || 1;

    const filteredListCustomers = useMemo(() => {
        if (!listSearch.trim()) return listCustomers;
        const q = listSearch.toLowerCase();
        return listCustomers.filter((c) =>
            (c.customer_name || '').toLowerCase().includes(q) ||
            (c.customer_id || '').toLowerCase().includes(q) ||
            (c.ip_address || '').toLowerCase().includes(q) ||
            (c.package || '').toLowerCase().includes(q)
        );
    }, [listCustomers, listSearch]);

    const closeMobileMenu = () => setMobileMenuOpen(false);

    const fmtMoney = (n) => `Nu. ${Number(n || 0).toLocaleString(undefined, {
        minimumFractionDigits: 2, maximumFractionDigits: 2
    })}`;

    return (
        <Box sx={{ minHeight: '100vh', bgcolor: '#fafafa' }}>
            <TopNav onSyncRouter={handleSync} syncLoading={syncLoading} />

            {/* ============== Mobile drawer ============== */}
            <Drawer
                anchor="left"
                open={mobileMenuOpen}
                onClose={closeMobileMenu}
            >
                <Box sx={{ width: 260, pt: 2 }} role="presentation">
                    <Box sx={{ px: 3, pb: 2 }}>
                        <Typography variant="h6" sx={{ fontWeight: 700, color: '#1565c0' }}>
                            CustBill
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                            {companyName}
                        </Typography>
                    </Box>
                    <Divider />
                    <List>
                        <ListItem disablePadding>
                            <ListItemButton
                                onClick={() => { closeMobileMenu(); navigate('/customers'); }}
                            >
                                <People sx={{ mr: 2, color: '#1976d2' }} />
                                <ListItemText primary="Customers" />
                            </ListItemButton>
                        </ListItem>
                        <ListItem disablePadding>
                            <ListItemButton
                                onClick={() => { closeMobileMenu(); navigate('/billing'); }}
                            >
                                <Payment sx={{ mr: 2, color: '#1976d2' }} />
                                <ListItemText primary="Billing" />
                            </ListItemButton>
                        </ListItem>
                        <ListItem disablePadding>
                            <ListItemButton
                                onClick={() => { closeMobileMenu(); handleSync(); }}
                                disabled={syncLoading}
                            >
                                <Sync sx={{ mr: 2, color: '#1976d2' }} />
                                <ListItemText primary={syncLoading ? 'Syncing...' : 'Sync with Router'} />
                            </ListItemButton>
                        </ListItem>
                    </List>
                    <Divider />
                    <List>
                        <ListItem disablePadding>
                            <ListItemButton
                                onClick={() => { closeMobileMenu(); handleLogout(); }}
                            >
                                <Logout sx={{ mr: 2, color: '#c62828' }} />
                                <ListItemText primary="Logout" primaryTypographyProps={{ color: '#c62828' }} />
                            </ListItemButton>
                        </ListItem>
                    </List>
                </Box>
            </Drawer>

            {/* ============== Main content ============== */}
            <Box sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
                <Box sx={{ mb: { xs: 3, md: 4 } }}>
                    <Typography
                        variant="h4"
                        gutterBottom
                        sx={{
                            fontWeight: 700,
                            color: '#1a237e',
                            fontSize: { xs: '1.5rem', sm: '1.75rem', md: '2.125rem' }
                        }}
                    >
                        Dashboard
                    </Typography>
                    <Typography variant="body2" color="textSecondary" sx={{ fontSize: { xs: '0.8rem', md: '0.875rem' } }}>
                        Tap any card to view the customer list and update payment status
                    </Typography>
                </Box>

                {/* ============== Stat cards ============== */}
                <Grid container spacing={{ xs: 2, md: 3 }} sx={{ mb: { xs: 3, md: 4 } }}>
                    {statCards.map((stat) => {
                        const percent = stat.key === 'all'
                            ? 100
                            : Math.round((stat.value / totalStats) * 100);

                        return (
                            <Grid item xs={12} sm={6} md={3} key={stat.key}>
                                <Card
                                    onClick={() => openCustomerList(stat.key)}
                                    sx={{
                                        position: 'relative',
                                        cursor: 'pointer',
                                        borderRadius: 3,
                                        color: '#fff',
                                        background: stat.gradient,
                                        overflow: 'hidden',
                                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                                        boxShadow: `0 4px 14px ${stat.shadow}`,
                                        '&:hover': {
                                            transform: { xs: 'none', md: 'translateY(-6px) scale(1.02)' },
                                            boxShadow: { xs: `0 4px 14px ${stat.shadow}`, md: `0 12px 28px ${stat.shadow}` },
                                            '& .stat-icon': { transform: 'scale(1.15) rotate(-5deg)', opacity: 0.35 }
                                        },
                                        '&:active': {
                                            transform: 'scale(0.98)'
                                        },
                                        '&::after': {
                                            content: '""',
                                            position: 'absolute',
                                            top: -50,
                                            right: -50,
                                            width: 160,
                                            height: 160,
                                            borderRadius: '50%',
                                            background: 'rgba(255,255,255,0.08)',
                                            pointerEvents: 'none'
                                        }
                                    }}
                                >
                                    <CardContent sx={{ position: 'relative', zIndex: 2, p: { xs: 2, md: 2.5 } }}>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                                <Typography
                                                    variant="overline"
                                                    sx={{
                                                        opacity: 0.9,
                                                        fontWeight: 600,
                                                        letterSpacing: 1,
                                                        fontSize: { xs: '0.65rem', md: '0.75rem' }
                                                    }}
                                                >
                                                    {stat.title}
                                                </Typography>
                                                <Typography
                                                    variant="h3"
                                                    sx={{
                                                        fontWeight: 700,
                                                        lineHeight: 1.1,
                                                        mt: 0.5,
                                                        fontSize: { xs: '1.75rem', sm: '2.25rem', md: '2.75rem' }
                                                    }}
                                                >
                                                    {loading ? '—' : stat.value}
                                                </Typography>
                                                <Typography
                                                    variant="caption"
                                                    sx={{ opacity: 0.85, display: 'block', mt: 0.5 }}
                                                >
                                                    {stat.subtitle}
                                                </Typography>
                                            </Box>
                                            <Box
                                                className="stat-icon"
                                                sx={{ opacity: 0.25, transition: 'all 0.3s ease', display: { xs: 'none', sm: 'block' } }}
                                            >
                                                {stat.icon}
                                            </Box>
                                        </Box>

                                        <Box sx={{ mt: { xs: 1.5, md: 2 } }}>
                                            <LinearProgress
                                                variant="determinate"
                                                value={loading ? 0 : Math.min(percent, 100)}
                                                sx={{
                                                    height: 5,
                                                    borderRadius: 3,
                                                    bgcolor: 'rgba(255,255,255,0.25)',
                                                    '& .MuiLinearProgress-bar': {
                                                        bgcolor: 'rgba(255,255,255,0.9)',
                                                        borderRadius: 3
                                                    }
                                                }}
                                            />
                                            <Typography
                                                variant="caption"
                                                sx={{ opacity: 0.8, mt: 0.5, display: 'block', fontSize: '0.7rem' }}
                                            >
                                                {loading ? '' : `${percent}% of total`}
                                            </Typography>
                                        </Box>
                                    </CardContent>
                                </Card>
                            </Grid>
                        );
                    })}
                </Grid>

                {/* ============== Dashboard analytics ============== */}
                {dashLoading ? (
                    <Paper sx={{ p: 5, mb: 3, textAlign: 'center', borderRadius: 3 }}>
                        <CircularProgress />
                        <Typography variant="body2" color="textSecondary" sx={{ mt: 2 }}>
                            Loading dashboard analytics...
                        </Typography>
                    </Paper>
                ) : dashStats ? (
                    <>
                        {/* Row 1: Four KPI cards */}
                        <Grid container spacing={2} sx={{ mb: 3 }}>
                            {/* Today's Revenue — two sections */}
                            <Grid item xs={12} sm={6} md={3}>
                                <Paper sx={{ p: 2.5, borderRadius: 3, height: '100%' }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                        <Avatar sx={{ bgcolor: '#2e7d32', width: 36, height: 36 }}>
                                            <AttachMoney fontSize="small" />
                                        </Avatar>
                                        <Typography variant="subtitle2" color="textSecondary">
                                            Today's Revenue
                                        </Typography>
                                    </Box>

                                    <Typography variant="h5" sx={{ fontWeight: 700, color: '#2e7d32', mb: 1.5 }}>
                                        {fmtMoney(dashStats.today_revenue)}
                                    </Typography>

                                    <Divider sx={{ mb: 1.5 }} />

                                    {/* New Connections */}
                                    <Box sx={{ mb: 1 }}>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <Typography variant="caption" color="textSecondary" sx={{ fontWeight: 600 }}>
                                                New Connections
                                            </Typography>
                                            <Typography variant="caption" color="textSecondary">
                                                {dashStats.today_install_count} inv
                                            </Typography>
                                        </Box>
                                        <Typography variant="body2" sx={{ fontWeight: 600, color: '#7b1fa2' }}>
                                            {fmtMoney(dashStats.today_install_revenue)}
                                        </Typography>
                                    </Box>

                                    {/* Monthly Invoices */}
                                    <Box>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <Typography variant="caption" color="textSecondary" sx={{ fontWeight: 600 }}>
                                                Monthly Invoices
                                            </Typography>
                                            <Typography variant="caption" color="textSecondary">
                                                {dashStats.today_monthly_count} inv
                                            </Typography>
                                        </Box>
                                        <Typography variant="body2" sx={{ fontWeight: 600, color: '#1976d2' }}>
                                            {fmtMoney(dashStats.today_monthly_revenue)}
                                        </Typography>
                                    </Box>
                                </Paper>
                            </Grid>

                            {/* Total Revenue */}
                            <Grid item xs={12} sm={6} md={3}>
                                <Paper sx={{ p: 2.5, borderRadius: 3, height: '100%' }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                                        <Avatar sx={{ bgcolor: '#1976d2', width: 36, height: 36 }}>
                                            <TrendingUp fontSize="small" />
                                        </Avatar>
                                        <Typography variant="subtitle2" color="textSecondary">
                                            Total Revenue
                                        </Typography>
                                    </Box>
                                    <Typography variant="h5" sx={{ fontWeight: 700, color: '#1976d2' }}>
                                        {fmtMoney(dashStats.total_revenue)}
                                    </Typography>
                                    <Typography variant="caption" color="textSecondary">
                                        All-time collected
                                    </Typography>
                                </Paper>
                            </Grid>

                            {/* Outstanding */}
                            <Grid item xs={12} sm={6} md={3}>
                                <Paper sx={{ p: 2.5, borderRadius: 3, height: '100%' }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                                        <Avatar sx={{ bgcolor: '#ed6c02', width: 36, height: 36 }}>
                                            <Warning fontSize="small" />
                                        </Avatar>
                                        <Typography variant="subtitle2" color="textSecondary">
                                            Outstanding
                                        </Typography>
                                    </Box>
                                    <Typography variant="h5" sx={{ fontWeight: 700, color: '#ed6c02' }}>
                                        {fmtMoney(dashStats.outstanding_amount)}
                                    </Typography>
                                    <Typography variant="caption" color="textSecondary">
                                        {dashStats.outstanding_count} unpaid invoice(s)
                                    </Typography>
                                </Paper>
                            </Grid>

                            {/* Overdue */}
                            <Grid item xs={12} sm={6} md={3}>
                                <Paper sx={{ p: 2.5, borderRadius: 3, height: '100%' }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                                        <Avatar sx={{ bgcolor: '#c62828', width: 36, height: 36 }}>
                                            <AssignmentLate fontSize="small" />
                                        </Avatar>
                                        <Typography variant="subtitle2" color="textSecondary">
                                            Overdue
                                        </Typography>
                                    </Box>
                                    <Typography variant="h5" sx={{ fontWeight: 700, color: '#c62828' }}>
                                        {fmtMoney(dashStats.overdue_amount)}
                                    </Typography>
                                    <Typography variant="caption" color="textSecondary">
                                        {dashStats.overdue_count} past due date
                                    </Typography>
                                </Paper>
                            </Grid>
                        </Grid>

                        {/* Row 2: Charts */}
                        <Grid container spacing={2} sx={{ mb: 3 }}>
                            {/* Package Distribution — horizontal bar */}
                            <Grid item xs={12} md={6}>
                                <Paper sx={{ p: 3, borderRadius: 3, height: 360, display: 'flex', flexDirection: 'column' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
                                        Package Distribution
                                    </Typography>
                                    {dashStats.package_distribution?.length > 0 ? (
                                        <Box sx={{ flexGrow: 1, minHeight: 0 }}>
                                            <ResponsiveContainer width="100%" height="100%">
                                                <BarChart
                                                    data={dashStats.package_distribution}
                                                    layout="vertical"
                                                    margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                                                >
                                                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                                                    <XAxis type="number" fontSize={11} />
                                                    <YAxis
                                                        type="category"
                                                        dataKey="package"
                                                        fontSize={11}
                                                        width={80}
                                                        interval={0}
                                                    />
                                                    <RechartsTooltip
                                                        formatter={(value) => `${value} customers`}
                                                        labelFormatter={(label) => `Package: ${label}`}
                                                    />
                                                    <Bar
                                                        dataKey="count"
                                                        fill="#1976d2"
                                                        radius={[0, 4, 4, 0]}
                                                        barSize={18}
                                                    >
                                                        {dashStats.package_distribution.map((entry, index) => (
                                                            <Cell key={index}
                                                                fill={PIE_COLORS[index % PIE_COLORS.length]} />
                                                        ))}
                                                    </Bar>
                                                </BarChart>
                                            </ResponsiveContainer>
                                        </Box>
                                    ) : (
                                        <Box sx={{ textAlign: 'center', py: 4, flexGrow: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                            <Typography color="textSecondary">
                                                No package data yet
                                            </Typography>
                                        </Box>
                                    )}
                                </Paper>
                            </Grid>

                            {/* Revenue last 6 months */}
                            <Grid item xs={12} md={6}>
                                <Paper sx={{ p: 3, borderRadius: 3, height: 360, display: 'flex', flexDirection: 'column' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
                                        Revenue — Last 6 Months
                                    </Typography>
                                    {dashStats.revenue_by_month?.length > 0 ? (
                                        <Box sx={{ flexGrow: 1, minHeight: 0 }}>
                                            <ResponsiveContainer width="100%" height="100%">
                                                <BarChart data={dashStats.revenue_by_month}>
                                                    <CartesianGrid strokeDasharray="3 3" />
                                                    <XAxis dataKey="label" fontSize={11} />
                                                    <YAxis fontSize={11} />
                                                    <RechartsTooltip formatter={(value) => fmtMoney(value)} />
                                                    <Bar dataKey="amount" fill="#1976d2" radius={[4, 4, 0, 0]} />
                                                </BarChart>
                                            </ResponsiveContainer>
                                        </Box>
                                    ) : (
                                        <Box sx={{ textAlign: 'center', py: 4, flexGrow: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                            <Typography color="textSecondary">
                                                No revenue data yet
                                            </Typography>
                                        </Box>
                                    )}
                                </Paper>
                            </Grid>
                        </Grid>

                        {/* Row 3: Secondary stats */}
                        <Grid container spacing={2}>
                            {/* Collection (This Month) */}
                            <Grid item xs={12} md={4}>
                                <Paper sx={{ p: 3, borderRadius: 3, height: 320, display: 'flex', flexDirection: 'column' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
                                        Collection (This Month)
                                    </Typography>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                        <Typography variant="body2" color="textSecondary">Billed</Typography>
                                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                            {fmtMoney(dashStats.this_month_billed)}
                                        </Typography>
                                    </Box>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                        <Typography variant="body2" color="textSecondary">Collected</Typography>
                                        <Typography variant="body2" sx={{ fontWeight: 600, color: '#2e7d32' }}>
                                            {fmtMoney(dashStats.this_month_collected)}
                                        </Typography>
                                    </Box>
                                    <LinearProgress
                                        variant="determinate"
                                        value={dashStats.collection_rate}
                                        sx={{
                                            height: 8, borderRadius: 4, mt: 2,
                                            bgcolor: '#e0e0e0',
                                            '& .MuiLinearProgress-bar': { bgcolor: '#2e7d32' }
                                        }}
                                    />
                                    <Typography variant="caption" color="textSecondary" sx={{ mt: 1, display: 'block' }}>
                                        {dashStats.collection_rate}% collected
                                    </Typography>
                                </Paper>
                            </Grid>

                            {/* Top Packages — scrollable */}
                            <Grid item xs={12} md={4}>
                                <Paper sx={{ p: 3, borderRadius: 3, height: 320, display: 'flex', flexDirection: 'column' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
                                        Top Packages
                                    </Typography>
                                    <Box sx={{ flexGrow: 1, overflowY: 'auto', minHeight: 0 }}>
                                        {dashStats.package_distribution?.length > 0 ? (
                                            <List dense sx={{ py: 0 }}>
                                                {dashStats.package_distribution.map((pkg, i) => (
                                                    <ListItem key={i} disableGutters>
                                                        <Avatar
                                                            sx={{
                                                                bgcolor: PIE_COLORS[i % PIE_COLORS.length],
                                                                width: 28, height: 28, mr: 1.5, fontSize: 13
                                                            }}
                                                        >
                                                            {i + 1}
                                                        </Avatar>
                                                        <ListItemText
                                                            primary={pkg.package}
                                                            secondary={`${pkg.count} customer${pkg.count !== 1 ? 's' : ''}`}
                                                            primaryTypographyProps={{ fontSize: '0.875rem', fontWeight: 500 }}
                                                            secondaryTypographyProps={{ fontSize: '0.75rem' }}
                                                        />
                                                        <Chip
                                                            size="small"
                                                            label={
                                                                stats.total_customers > 0
                                                                    ? `${Math.round((pkg.count / stats.total_customers) * 100)}%`
                                                                    : '0%'
                                                            }
                                                        />
                                                    </ListItem>
                                                ))}
                                            </List>
                                        ) : (
                                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
                                                <Typography variant="body2" color="textSecondary">
                                                    No packages assigned yet
                                                </Typography>
                                            </Box>
                                        )}
                                    </Box>
                                </Paper>
                            </Grid>

                            {/* Customers */}
                            <Grid item xs={12} md={4}>
                                <Paper sx={{ p: 3, borderRadius: 3, height: 320, display: 'flex', flexDirection: 'column' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
                                        Customers
                                    </Typography>
                                    <Stack spacing={1.5}>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                            <Typography variant="body2" color="textSecondary">Active</Typography>
                                            <Typography variant="body2" sx={{ fontWeight: 600, color: '#2e7d32' }}>
                                                {dashStats.active_customers}
                                            </Typography>
                                        </Box>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                            <Typography variant="body2" color="textSecondary">Inactive</Typography>
                                            <Typography variant="body2" sx={{ fontWeight: 600, color: '#c62828' }}>
                                                {dashStats.inactive_customers}
                                            </Typography>
                                        </Box>
                                        <Divider />
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                <PersonAdd fontSize="small" color="primary" />
                                                <Typography variant="body2" color="textSecondary">
                                                    New this month
                                                </Typography>
                                            </Box>
                                            <Typography variant="body2" sx={{ fontWeight: 600, color: '#1976d2' }}>
                                                +{dashStats.new_customers_this_month}
                                            </Typography>
                                        </Box>
                                    </Stack>
                                </Paper>
                            </Grid>
                        </Grid>
                    </>
                ) : (
                    <Paper sx={{ p: 4, mb: 3, textAlign: 'center', borderRadius: 3 }}>
                        <Typography color="textSecondary">
                            Could not load dashboard statistics
                        </Typography>
                    </Paper>
                )}
            </Box>

            {/* ============== Customer list dialog ============== */}
            <Dialog
                open={listDialogOpen}
                onClose={() => setListDialogOpen(false)}
                maxWidth="lg"
                fullWidth
                fullScreen={isMobile}
                PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3, overflow: 'hidden' } }}
            >
                <DialogTitle
                    sx={{
                        background: 'linear-gradient(90deg, #1565c0 0%, #1976d2 100%)',
                        color: '#fff',
                        py: 2
                    }}
                >
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                        <Typography variant="h6" sx={{ fontWeight: 600, fontSize: { xs: '1rem', md: '1.25rem' } }}>
                            {listDialogTitle}
                        </Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Chip
                                label={`${filteredListCustomers.length}${listSearch ? ` / ${listCustomers.length}` : ''}`}
                                size="small"
                                sx={{
                                    bgcolor: 'rgba(255,255,255,0.2)',
                                    color: '#fff',
                                    fontWeight: 600
                                }}
                            />
                            {isMobile && (
                                <IconButton
                                    size="small"
                                    onClick={() => setListDialogOpen(false)}
                                    sx={{ color: '#fff' }}
                                >
                                    <Close />
                                </IconButton>
                            )}
                        </Box>
                    </Box>
                </DialogTitle>

                {!listLoading && listCustomers.length > 0 && (
                    <Box sx={{ p: 2, borderBottom: '1px solid #eaeef2', bgcolor: '#fafbfc' }}>
                        <TextField
                            fullWidth
                            size="small"
                            placeholder="Search by name, VLAN, IP, or package..."
                            value={listSearch}
                            onChange={(e) => setListSearch(e.target.value)}
                            InputProps={{
                                startAdornment: (
                                    <InputAdornment position="start">
                                        <Search fontSize="small" />
                                    </InputAdornment>
                                ),
                                endAdornment: listSearch && (
                                    <InputAdornment position="end">
                                        <IconButton size="small" onClick={() => setListSearch('')}>
                                            <Clear fontSize="small" />
                                        </IconButton>
                                    </InputAdornment>
                                ),
                                sx: { borderRadius: 2, bgcolor: '#fff' }
                            }}
                        />
                    </Box>
                )}

                <DialogContent sx={{ p: 0, bgcolor: '#fafbfc' }}>
                    {listLoading ? (
                        <Box sx={{ textAlign: 'center', py: 8 }}>
                            <CircularProgress />
                            <Typography variant="body2" color="textSecondary" sx={{ mt: 2 }}>
                                Loading customers...
                            </Typography>
                        </Box>
                    ) : filteredListCustomers.length === 0 ? (
                        <Box sx={{ textAlign: 'center', py: 6 }}>
                            <Typography variant="body1" color="textSecondary">
                                {listSearch ? 'No matches for your search' : 'No customers in this category'}
                            </Typography>
                        </Box>
                    ) : (
                        <>
                            <Box sx={{ display: { xs: 'block', md: 'none' }, p: 2 }}>
                                <Stack spacing={1.5}>
                                    {filteredListCustomers.map((c) => (
                                        <Paper
                                            key={c.id}
                                            sx={{
                                                p: 2,
                                                borderRadius: 2,
                                                border: '1px solid #eaeef2',
                                                bgcolor: '#fff',
                                                transition: 'all 0.15s',
                                                '&:active': { bgcolor: '#f0f4ff', transform: 'scale(0.99)' }
                                            }}
                                        >
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5, gap: 1 }}>
                                                <Box sx={{ flex: 1, minWidth: 0 }}>
                                                    <Typography variant="subtitle1" sx={{ fontWeight: 600, lineHeight: 1.2 }} noWrap>
                                                        {c.customer_name}
                                                    </Typography>
                                                    <Typography variant="caption" color="textSecondary" sx={{ fontFamily: 'monospace', fontSize: '0.7rem' }}>
                                                        {c.customer_id}
                                                    </Typography>
                                                </Box>
                                                {getStatusChip(c.payment_status)}
                                            </Box>

                                            <Grid container spacing={1.5} sx={{ mb: 1.5 }}>
                                                <Grid item xs={6}>
                                                    <Typography variant="caption" color="textSecondary" sx={{ fontSize: '0.7rem' }}>
                                                        Package
                                                    </Typography>
                                                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                                        {c.package || '—'}
                                                    </Typography>
                                                </Grid>
                                                <Grid item xs={6}>
                                                    <Typography variant="caption" color="textSecondary" sx={{ fontSize: '0.7rem' }}>
                                                        Due Date
                                                    </Typography>
                                                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                                        {c.due_date ? new Date(c.due_date).toLocaleDateString() : '—'}
                                                    </Typography>
                                                </Grid>
                                            </Grid>

                                            <Button
                                                fullWidth
                                                variant="outlined"
                                                size="small"
                                                startIcon={<Edit fontSize="small" />}
                                                onClick={() => openPaymentDialog(c)}
                                                sx={{
                                                    borderRadius: 2,
                                                    textTransform: 'none',
                                                    fontWeight: 600,
                                                    py: 1
                                                }}
                                            >
                                                Update Payment Status
                                            </Button>
                                        </Paper>
                                    ))}
                                </Stack>
                            </Box>

                            <TableContainer sx={{ display: { xs: 'none', md: 'block' } }}>
                                <Table size="small" stickyHeader>
                                    <TableHead>
                                        <TableRow>
                                            <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Customer</TableCell>
                                            <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Customer ID</TableCell>
                                            <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Package</TableCell>
                                            <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Payment Status</TableCell>
                                            <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Due Date</TableCell>
                                            <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Action</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {filteredListCustomers.map((c) => (
                                            <TableRow
                                                key={c.id}
                                                hover
                                                sx={{
                                                    '&:hover': {
                                                        bgcolor: alpha(theme.palette.primary.main, 0.04)
                                                    },
                                                    '&:hover .edit-btn': {
                                                        bgcolor: alpha(theme.palette.primary.main, 0.12)
                                                    },
                                                    transition: 'background-color 0.15s'
                                                }}
                                            >
                                                <TableCell sx={{ fontWeight: 500 }}>{c.customer_name}</TableCell>
                                                <TableCell>
                                                    <Chip
                                                        label={c.customer_id}
                                                        size="small"
                                                        variant="outlined"
                                                        sx={{ fontSize: '0.7rem', fontFamily: 'monospace' }}
                                                    />
                                                </TableCell>
                                                <TableCell>{c.package || '—'}</TableCell>
                                                <TableCell>{getStatusChip(c.payment_status)}</TableCell>
                                                <TableCell>
                                                    {c.due_date ? new Date(c.due_date).toLocaleDateString() : '—'}
                                                </TableCell>
                                                <TableCell align="right">
                                                    <Tooltip title="Update payment status">
                                                        <IconButton
                                                            className="edit-btn"
                                                            size="small"
                                                            onClick={() => openPaymentDialog(c)}
                                                            sx={{
                                                                transition: 'background-color 0.2s',
                                                                '&:hover': { transform: 'scale(1.1)' }
                                                            }}
                                                        >
                                                            <Edit fontSize="small" />
                                                        </IconButton>
                                                    </Tooltip>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        </>
                    )}
                </DialogContent>

                {!isMobile && (
                    <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #eaeef2' }}>
                        <Button
                            onClick={() => setListDialogOpen(false)}
                            variant="contained"
                            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                        >
                            Close
                        </Button>
                    </DialogActions>
                )}
            </Dialog>

            {/* ============== Payment edit dialog ============== */}
            <Dialog
                open={paymentDialogOpen}
                onClose={() => setPaymentDialogOpen(false)}
                maxWidth="xs"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 600 }}>
                    Update Payment Status
                </DialogTitle>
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
                        onClick={() => setPaymentDialogOpen(false)}
                        disabled={paymentSaving}
                        sx={{ textTransform: 'none' }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handlePaymentUpdate}
                        disabled={paymentSaving}
                        startIcon={paymentSaving ? <CircularProgress size={16} color="inherit" /> : <Payment />}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                    >
                        {paymentSaving ? 'Saving...' : 'Update'}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ============== Sync results dialog ============== */}
            <Dialog
                open={openResultsDialog}
                onClose={() => setOpenResultsDialog(false)}
                maxWidth="md"
                fullWidth
                fullScreen={isMobile}
                PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3 } }}
            >
                <DialogTitle>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <Typography variant="h6" sx={{ fontWeight: 600 }}>Sync Results</Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Chip label={`${syncResults?.updated || 0} Updated`} color="primary" size="small" />
                            {isMobile && (
                                <IconButton size="small" onClick={() => setOpenResultsDialog(false)}>
                                    <Close />
                                </IconButton>
                            )}
                        </Box>
                    </Box>
                </DialogTitle>
                <DialogContent dividers>
                    {syncResults && (
                        <>
                            <Grid container spacing={2} sx={{ mb: 2 }}>
                                <Grid item xs={4}>
                                    <Paper sx={{ p: 2, textAlign: 'center', borderRadius: 2 }}>
                                        <Typography variant="h6" color="primary">{syncResults.total_customers || 0}</Typography>
                                        <Typography variant="caption" color="textSecondary">Total</Typography>
                                    </Paper>
                                </Grid>
                                <Grid item xs={4}>
                                    <Paper sx={{ p: 2, textAlign: 'center', borderRadius: 2 }}>
                                        <Typography variant="h6" color="success.main">{syncResults.enabled || 0}</Typography>
                                        <Typography variant="caption" color="textSecondary">Enabled</Typography>
                                    </Paper>
                                </Grid>
                                <Grid item xs={4}>
                                    <Paper sx={{ p: 2, textAlign: 'center', borderRadius: 2 }}>
                                        <Typography variant="h6" color="error.main">{syncResults.disabled || 0}</Typography>
                                        <Typography variant="caption" color="textSecondary">Disabled</Typography>
                                    </Paper>
                                </Grid>
                            </Grid>

                            {syncResults.next_due_date && (
                                <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>
                                    📅 Next Due Date: {syncResults.next_due_date}
                                </Typography>
                            )}

                            <Divider sx={{ my: 2 }} />

                            <Typography variant="subtitle2" gutterBottom>Customer Details:</Typography>
                            <List dense>
                                {syncResults.results?.map((result, index) => (
                                    <ListItem key={index} divider>
                                        <ListItemText
                                            primary={
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                                    <Typography variant="body2">{result.customer_name}</Typography>
                                                    <Chip
                                                        label={result.payment_status || 'N/A'}
                                                        size="small"
                                                        color={
                                                            result.payment_status === 'paid' ? 'success' :
                                                            result.payment_status === 'no' ? 'error' :
                                                            'warning'
                                                        }
                                                    />
                                                </Box>
                                            }
                                            secondary={
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5, flexWrap: 'wrap' }}>
                                                    <Typography variant="caption" color="textSecondary">
                                                        VLAN: {result.customer_id}
                                                    </Typography>
                                                    <Typography variant="caption" color="textSecondary">
                                                        Router: {result.router_status || 'N/A'}
                                                    </Typography>
                                                    {getStatusChip(result.action)}
                                                </Box>
                                            }
                                        />
                                    </ListItem>
                                ))}
                            </List>
                        </>
                    )}
                </DialogContent>
                {!isMobile && (
                    <DialogActions>
                        <Button
                            onClick={() => setOpenResultsDialog(false)}
                            color="primary"
                            variant="contained"
                            sx={{ borderRadius: 2, textTransform: 'none' }}
                        >
                            Close
                        </Button>
                    </DialogActions>
                )}
            </Dialog>
        </Box>
    );
}

export default Dashboard;