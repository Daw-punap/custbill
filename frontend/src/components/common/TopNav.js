import React, { useState } from 'react';
import {
    AppBar, Toolbar, Typography, Button, IconButton, Menu, MenuItem,
    Box, Avatar, Divider, ListItemIcon, useMediaQuery, Drawer, List,
    ListItem, ListItemButton, ListItemText, Collapse
} from '@mui/material';
import {
    Dashboard as DashboardIcon,
    People as PeopleIcon,
    Receipt as ReceiptIcon,
    Router as RouterIcon,
    Menu as MenuIcon,
    Logout as LogoutIcon,
    Person as PersonIcon,
    Lock as LockIcon,
    Add as AddIcon,
    Inventory2 as PackageIcon,
    Sync as SyncIcon,
    ExpandLess,
    ExpandMore,
    BarChart as ReportIcon,
    AccountBalanceWallet as ExpenseIcon,
    ManageAccounts as ManageUsersIcon,
    LockReset as LockResetIcon,
} from '@mui/icons-material';
import { useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'react-toastify';

const STATIC_URL = process.env.REACT_APP_STATIC_URL || 'http://localhost:5000/static';

function TopNav({ onSyncRouter, syncLoading = false }) {
    const navigate = useNavigate();
    const location = useLocation();
    const isMobile = useMediaQuery('(max-width:900px)');

    // Desktop dropdowns
    const [customersAnchor, setCustomersAnchor] = useState(null);
    const [billingAnchor, setBillingAnchor] = useState(null);
    const [networkAnchor, setNetworkAnchor] = useState(null);
    const [userAnchor, setUserAnchor] = useState(null);

    // Mobile drawer
    const [mobileOpen, setMobileOpen] = useState(false);
    const [mobileCustomersOpen, setMobileCustomersOpen] = useState(false);
    const [mobileBillingOpen, setMobileBillingOpen] = useState(false);
    const [mobileNetworkOpen, setMobileNetworkOpen] = useState(false);

    const companyName = localStorage.getItem('company_name') || 'ISP';
    const username = localStorage.getItem('username') || 'Admin';
    const role = localStorage.getItem('role') || 'staff';
    const canManageUsers = role === 'owner' || role === 'admin';

    // ---- Handlers ----
    const handleLogout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('isp_id');
        localStorage.removeItem('user_id');
        localStorage.removeItem('username');
        localStorage.removeItem('full_name');
        localStorage.removeItem('role');
        localStorage.removeItem('company_name');
        localStorage.removeItem('api_key');
        localStorage.removeItem('subscription_plan');
        navigate('/login');
        toast.info('Logged out');
    };

    const handleNav = (path) => {
        navigate(path);
        setCustomersAnchor(null);
        setBillingAnchor(null);
        setNetworkAnchor(null);
        setUserAnchor(null);
        setMobileOpen(false);
    };

    const handleSync = () => {
        setNetworkAnchor(null);
        setMobileOpen(false);
        if (onSyncRouter) {
            onSyncRouter();
        } else {
            toast.info('Sync is available on the Dashboard');
            navigate('/');
        }
    };

    // ---- Active state helpers ----
    const isActive = (path) => location.pathname === path;
    const isInSection = (paths) => paths.some((p) => location.pathname.startsWith(p));

    // ---- Desktop menu button style ----
    const navButtonSx = (active) => ({
        color: '#fff',
        borderRadius: 2,
        mx: 0.5,
        px: 2,
        textTransform: 'none',
        fontWeight: active ? 700 : 500,
        bgcolor: active ? 'rgba(255,255,255,0.18)' : 'transparent',
        borderBottom: active ? '2px solid #fff' : '2px solid transparent',
        '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' },
        transition: 'all 0.2s'
    });

    const userButtonSx = {
        color: '#fff',
        borderRadius: 2,
        textTransform: 'none',
        fontWeight: 500,
        '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' }
    };

    return (
        <>
            <AppBar
                position="static"
                elevation={0}
                sx={{
                    background: 'linear-gradient(90deg, #1565c0 0%, #1976d2 100%)',
                    boxShadow: '0 2px 12px rgba(21, 101, 192, 0.25)'
                }}
            >
                <Toolbar sx={{ gap: 1 }}>
                    {/* Mobile hamburger */}
                    {isMobile && (
                        <IconButton
                            color="inherit"
                            edge="start"
                            onClick={() => setMobileOpen(true)}
                            sx={{ mr: 0.5 }}
                        >
                            <MenuIcon />
                        </IconButton>
                    )}

                    {/* Logo — leftmost corner */}
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            mr: { xs: 0.5, md: 1.5 },
                            flexShrink: 0,
                        }}
                    >
                        <Box
                            component="img"
                            src={`/static/sk.png`}
                            alt="Logo"
                            sx={{
                                height: { xs: 32, sm: 36, md: 40 },
                                width: 'auto',
                                maxWidth: { xs: 90, sm: 120, md: 150 },
                                objectFit: 'contain',
                                display: 'block',
                            }}
                            onError={(e) => { e.target.style.display = 'none'; }}
                        />
                    </Box>

                    {/* Brand */}
                    <Typography
                        variant="h6"
                        sx={{
                            fontWeight: 700,
                            fontSize: { xs: '0.95rem', md: '1.05rem' },
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            mr: isMobile ? 0 : 3
                        }}
                    >
                        ISP Billing
                        <Box
                            component="span"
                            sx={{ fontWeight: 400, opacity: 0.85, ml: 1, display: { xs: 'none', sm: 'inline' } }}
                        >
                            — {companyName}
                        </Box>
                    </Typography>

                    {/* Desktop navigation */}
                    {!isMobile && (
                        <Box sx={{ display: 'flex', alignItems: 'center', flexGrow: 1, ml: 2 }}>
                            {/* Dashboard */}
                            <Button
                                onClick={() => handleNav('/')}
                                startIcon={<DashboardIcon fontSize="small" />}
                                sx={navButtonSx(isActive('/'))}
                            >
                                Dashboard
                            </Button>

                            {/* Reports */}
                            <Button
                                onClick={() => handleNav('/reports')}
                                startIcon={<ReportIcon fontSize="small" />}
                                sx={navButtonSx(isInSection(['/reports']))}
                            >
                                Reports
                            </Button>

                            {/* Expenses */}
                            <Button
                                onClick={() => handleNav('/expenses')}
                                startIcon={<ExpenseIcon fontSize="small" />}
                                sx={navButtonSx(isActive('/expenses'))}
                            >
                                Expenses
                            </Button>

                            {/* Complaints */}
                            <Button
                                onClick={() => handleNav('/complaints')}
                                startIcon={<ReportIcon fontSize="small" />}
                                sx={navButtonSx(isInSection(['/complaints']))}
                            >
                                Complaints
                            </Button>

                            {/* Customers dropdown */}
                            <Button
                                onClick={(e) => setCustomersAnchor(e.currentTarget)}
                                endIcon={<ExpandMore fontSize="small" />}
                                startIcon={<PeopleIcon fontSize="small" />}
                                sx={navButtonSx(isInSection(['/customers']))}
                            >
                                Customers
                            </Button>
                            <Menu
                                anchorEl={customersAnchor}
                                open={Boolean(customersAnchor)}
                                onClose={() => setCustomersAnchor(null)}
                                PaperProps={{ sx: { borderRadius: 2, mt: 1, minWidth: 220 } }}
                            >
                                <MenuItem onClick={() => handleNav('/customers')}>
                                    <ListItemIcon><PeopleIcon fontSize="small" /></ListItemIcon>
                                    Manage Customers
                                </MenuItem>
                                <MenuItem onClick={() => handleNav('/customers?action=add')}>
                                    <ListItemIcon><AddIcon fontSize="small" /></ListItemIcon>
                                    Add Customer
                                </MenuItem>
                            </Menu>

                            {/* Billing dropdown */}
                            <Button
                                onClick={(e) => setBillingAnchor(e.currentTarget)}
                                endIcon={<ExpandMore fontSize="small" />}
                                startIcon={<ReceiptIcon fontSize="small" />}
                                sx={navButtonSx(isInSection(['/billing', '/invoices', '/packages']))}
                            >
                                Billing
                            </Button>
                            <Menu
                                anchorEl={billingAnchor}
                                open={Boolean(billingAnchor)}
                                onClose={() => setBillingAnchor(null)}
                                PaperProps={{ sx: { borderRadius: 2, mt: 1, minWidth: 240 } }}
                            >
                                <MenuItem onClick={() => handleNav('/invoices')}>
                                    <ListItemIcon><ReceiptIcon fontSize="small" /></ListItemIcon>
                                    Invoices
                                </MenuItem>
                                <MenuItem onClick={() => handleNav('/billing')}>
                                    <ListItemIcon><PeopleIcon fontSize="small" /></ListItemIcon>
                                    Billing Management
                                </MenuItem>
                                <MenuItem onClick={() => handleNav('/packages')}>
                                    <ListItemIcon><PackageIcon fontSize="small" /></ListItemIcon>
                                    Packages
                                </MenuItem>
                                <Divider />
                                <MenuItem onClick={() => handleNav('/invoices?action=generate-bulk')}>
                                    <ListItemIcon><ReceiptIcon fontSize="small" /></ListItemIcon>
                                    Generate Monthly Invoices
                                </MenuItem>
                            </Menu>

                            {/* Network dropdown */}
                            <Button
                                onClick={(e) => setNetworkAnchor(e.currentTarget)}
                                endIcon={<ExpandMore fontSize="small" />}
                                startIcon={<RouterIcon fontSize="small" />}
                                sx={navButtonSx(false)}
                            >
                                Network
                            </Button>
                            <Menu
                                anchorEl={networkAnchor}
                                open={Boolean(networkAnchor)}
                                onClose={() => setNetworkAnchor(null)}
                                PaperProps={{ sx: { borderRadius: 2, mt: 1, minWidth: 260 } }}
                            >
                                <MenuItem onClick={handleSync} disabled={syncLoading}>
                                    <ListItemIcon><SyncIcon fontSize="small" /></ListItemIcon>
                                    {syncLoading ? 'Syncing...' : 'Sync with Router'}
                                </MenuItem>
                                <MenuItem onClick={() => { setNetworkAnchor(null); toast.info('Router Status — coming soon'); }}>
                                    <ListItemIcon><RouterIcon fontSize="small" /></ListItemIcon>
                                    Router Status
                                </MenuItem>
                                <Divider />
                                <MenuItem disabled>
                                    <ListItemIcon><RouterIcon fontSize="small" /></ListItemIcon>
                                    ONU / ACS Management
                                    <Typography variant="caption" sx={{ ml: 1, color: '#999' }}>(soon)</Typography>
                                </MenuItem>
                            </Menu>
                        </Box>
                    )}

                    {/* Spacer for mobile */}
                    {isMobile && <Box sx={{ flexGrow: 1 }} />}

                    {/* User menu */}
                    <Button
                        onClick={(e) => setUserAnchor(e.currentTarget)}
                        startIcon={
                            <Avatar sx={{ width: 28, height: 28, bgcolor: 'rgba(255,255,255,0.3)', fontSize: '0.8rem' }}>
                                {username.charAt(0).toUpperCase()}
                            </Avatar>
                        }
                        endIcon={<ExpandMore fontSize="small" />}
                        sx={userButtonSx}
                    >
                        {!isMobile && username}
                    </Button>
                    <Menu
                        anchorEl={userAnchor}
                        open={Boolean(userAnchor)}
                        onClose={() => setUserAnchor(null)}
                        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                        PaperProps={{ sx: { borderRadius: 2, mt: 1, minWidth: 200 } }}
                    >
                        <MenuItem onClick={() => { setUserAnchor(null); toast.info('Profile — coming soon'); }}>
                            <ListItemIcon><PersonIcon fontSize="small" /></ListItemIcon>
                            Profile
                        </MenuItem>

                        {canManageUsers && (
                            <MenuItem onClick={() => { setUserAnchor(null); navigate('/users'); }}>
                                <ListItemIcon><ManageUsersIcon fontSize="small" /></ListItemIcon>
                                Manage Users
                            </MenuItem>
                        )}

                        <MenuItem onClick={() => { setUserAnchor(null); navigate('/change-password'); }}>
                            <ListItemIcon><LockResetIcon fontSize="small" /></ListItemIcon>
                            Change Password
                        </MenuItem>
                        <Divider />
                        <MenuItem onClick={() => { setUserAnchor(null); handleLogout(); }}>
                            <ListItemIcon><LogoutIcon fontSize="small" color="error" /></ListItemIcon>
                            <Typography color="error">Logout</Typography>
                        </MenuItem>
                    </Menu>
                </Toolbar>
            </AppBar>

            {/* ============ Mobile Drawer ============ */}
            <Drawer
                anchor="left"
                open={mobileOpen}
                onClose={() => setMobileOpen(false)}
                PaperProps={{ sx: { width: 280 } }}
            >
                <Box sx={{ p: 2, pt: 3, display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box
                        component="img"
                        src={`${STATIC_URL}/logo.png`}
                        alt="Logo"
                        sx={{
                            height: 40,
                            width: 'auto',
                            maxWidth: 120,
                            objectFit: 'contain',
                        }}
                        onError={(e) => { e.target.style.display = 'none'; }}
                    />
                    <Box>
                        <Typography variant="h6" sx={{ fontWeight: 700, color: '#1565c0', lineHeight: 1.2 }}>
                            ISP Billing
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                            {companyName}
                        </Typography>
                    </Box>
                </Box>
                <Divider />

                <List>
                    {/* Dashboard */}
                    <ListItem disablePadding>
                        <ListItemButton
                            onClick={() => handleNav('/')}
                            selected={isActive('/')}
                        >
                            <ListItemIcon><DashboardIcon sx={{ color: '#1976d2' }} /></ListItemIcon>
                            <ListItemText primary="Dashboard" />
                        </ListItemButton>
                    </ListItem>

                    {/* Expenses */}
                    <ListItem disablePadding>
                        <ListItemButton
                            onClick={() => handleNav('/expenses')}
                            selected={isActive('/expenses')}
                        >
                            <ListItemIcon><ExpenseIcon sx={{ color: '#1976d2' }} /></ListItemIcon>
                            <ListItemText primary="Expenses" />
                        </ListItemButton>
                    </ListItem>

                    {/* Complaints */}
                    <ListItem disablePadding>
                        <ListItemButton
                            onClick={() => handleNav('/complaints')}
                            selected={isActive('/complaints')}
                        >
                            <ListItemIcon><ReportIcon sx={{ color: '#1976d2' }} /></ListItemIcon>
                            <ListItemText primary="Complaints" />
                        </ListItemButton>
                    </ListItem>

                    {/* Customers */}
                    <ListItem disablePadding>
                        <ListItemButton onClick={() => setMobileCustomersOpen(!mobileCustomersOpen)}>
                            <ListItemIcon><PeopleIcon sx={{ color: '#1976d2' }} /></ListItemIcon>
                            <ListItemText primary="Customers" />
                            {mobileCustomersOpen ? <ExpandLess /> : <ExpandMore />}
                        </ListItemButton>
                    </ListItem>
                    <Collapse in={mobileCustomersOpen} timeout="auto" unmountOnExit>
                        <List component="div" disablePadding>
                            <ListItemButton sx={{ pl: 4 }} onClick={() => handleNav('/customers')}>
                                <ListItemText primary="All Customers" />
                            </ListItemButton>
                            <ListItemButton sx={{ pl: 4 }} onClick={() => handleNav('/customers?action=add')}>
                                <ListItemText primary="Add Customer" />
                            </ListItemButton>
                        </List>
                    </Collapse>

                    {/* Billing */}
                    <ListItem disablePadding>
                        <ListItemButton onClick={() => setMobileBillingOpen(!mobileBillingOpen)}>
                            <ListItemIcon><ReceiptIcon sx={{ color: '#1976d2' }} /></ListItemIcon>
                            <ListItemText primary="Billing" />
                            {mobileBillingOpen ? <ExpandLess /> : <ExpandMore />}
                        </ListItemButton>
                    </ListItem>
                    <Collapse in={mobileBillingOpen} timeout="auto" unmountOnExit>
                        <List component="div" disablePadding>
                            <ListItemButton sx={{ pl: 4 }} onClick={() => handleNav('/invoices')}>
                                <ListItemText primary="Invoices" />
                            </ListItemButton>
                            <ListItemButton sx={{ pl: 4 }} onClick={() => handleNav('/billing')}>
                                <ListItemText primary="Billing Management" />
                            </ListItemButton>
                            <ListItemButton sx={{ pl: 4 }} onClick={() => handleNav('/packages')}>
                                <ListItemText primary="Packages" />
                            </ListItemButton>
                            <ListItemButton sx={{ pl: 4 }} onClick={() => handleNav('/invoices?action=generate-bulk')}>
                                <ListItemText primary="Generate Monthly Invoices" />
                            </ListItemButton>
                        </List>
                    </Collapse>

                    {/* Reports */}
                    <ListItem disablePadding>
                        <ListItemButton
                            onClick={() => handleNav('/reports')}
                            selected={isInSection(['/reports'])}
                        >
                            <ListItemIcon><ReportIcon sx={{ color: '#1976d2' }} /></ListItemIcon>
                            <ListItemText primary="Reports" />
                        </ListItemButton>
                    </ListItem>

                    {/* Network */}
                    <ListItem disablePadding>
                        <ListItemButton onClick={() => setMobileNetworkOpen(!mobileNetworkOpen)}>
                            <ListItemIcon><RouterIcon sx={{ color: '#1976d2' }} /></ListItemIcon>
                            <ListItemText primary="Network" />
                            {mobileNetworkOpen ? <ExpandLess /> : <ExpandMore />}
                        </ListItemButton>
                    </ListItem>
                    <Collapse in={mobileNetworkOpen} timeout="auto" unmountOnExit>
                        <List component="div" disablePadding>
                            <ListItemButton sx={{ pl: 4 }} onClick={handleSync} disabled={syncLoading}>
                                <ListItemText primary={syncLoading ? 'Syncing...' : 'Sync with Router'} />
                            </ListItemButton>
                            <ListItemButton sx={{ pl: 4 }} disabled>
                                <ListItemText primary="Router Status" />
                            </ListItemButton>
                            <ListItemButton sx={{ pl: 4 }} disabled>
                                <ListItemText primary="ONU / ACS Management" />
                            </ListItemButton>
                        </List>
                    </Collapse>

                    <Divider sx={{ my: 1 }} />

                    {/* User */}
                    <ListItem disablePadding>
                        <ListItemButton disabled>
                            <ListItemIcon><PersonIcon /></ListItemIcon>
                            <ListItemText primary="Profile" />
                        </ListItemButton>
                    </ListItem>

                    {canManageUsers && (
                        <ListItem disablePadding>
                            <ListItemButton
                                onClick={() => handleNav('/users')}
                                selected={isActive('/users')}
                            >
                                <ListItemIcon><ManageUsersIcon sx={{ color: '#1976d2' }} /></ListItemIcon>
                                <ListItemText primary="Manage Users" />
                            </ListItemButton>
                        </ListItem>
                    )}

                    <ListItem disablePadding>
                        <ListItemButton
                            onClick={() => handleNav('/change-password')}
                            selected={isActive('/change-password')}
                        >
                            <ListItemIcon><LockResetIcon sx={{ color: '#1976d2' }} /></ListItemIcon>
                            <ListItemText primary="Change Password" />
                        </ListItemButton>
                    </ListItem>

                    <ListItem disablePadding>
                        <ListItemButton onClick={handleLogout}>
                            <ListItemIcon><LogoutIcon color="error" /></ListItemIcon>
                            <ListItemText primary="Logout" primaryTypographyProps={{ color: 'error' }} />
                        </ListItemButton>
                    </ListItem>
                </List>
            </Drawer>
        </>
    );
}

export default TopNav;