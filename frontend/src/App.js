import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { Box } from '@mui/material';

import Login from './components/auth/Login';
import Dashboard from './components/dashboard/Dashboard';
import CustomerList from './components/customers/CustomerList';
import BillingManagement from './components/billing/BillingManagement';

import Packages from './pages/Packages';
import Invoices from './pages/Invoices';

import Footer from './components/common/Footer';

import Expenses from './pages/Expenses';

import Reports from './pages/Reports';

import Complaints from './pages/Complaints';

import Users from './Users';
import ChangePassword from './ChangePassword';



const theme = createTheme({
    palette: {
        primary: { main: '#1976d2' },
        secondary: { main: '#dc004e' },
        background: { default: '#fafafa' }
    }
});

/**
 * Layout wrapper — keeps footer at bottom on short pages,
 * and hides it on the login page.
 */
function AppLayout() {
    const location = useLocation();
    const hideFooter = location.pathname === '/login';

    return (
        <Box
            sx={{
                display: 'flex',
                flexDirection: 'column',
                minHeight: '100vh',
            }}
        >
            <Box sx={{ flexGrow: 1 }}>
                <Routes>
                    <Route path="/login" element={<Login />} />
                    <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                    <Route path="/customers" element={<ProtectedRoute><CustomerList /></ProtectedRoute>} />
                    <Route path="/billing" element={<ProtectedRoute><BillingManagement /></ProtectedRoute>} />
                    <Route path="/packages" element={<ProtectedRoute><Packages /></ProtectedRoute>} />
                    <Route path="/invoices" element={<ProtectedRoute><Invoices /></ProtectedRoute>} />
                    <Route path="*" element={<Navigate to="/" />} />
                    <Route path="/expenses" element={<Expenses />} />
                    <Route path="/reports" element={<Reports />} />
                    <Route path="/complaints" element={<Complaints />} />
                    <Route path="/users" element={<Users />} />
                    <Route path="/change-password" element={<ChangePassword />} />
                </Routes>
            </Box>

            {!hideFooter && <Footer />}
        </Box>
    );
}

/**
 * Protected route — redirects to login if no token.
 */
function ProtectedRoute({ children }) {
    const token = localStorage.getItem('token');
    return token ? children : <Navigate to="/login" replace />;
}

function App() {
    return (
        <ThemeProvider theme={theme}>
            <CssBaseline />
            <Router>
                <AppLayout />
            </Router>
            <ToastContainer position="top-right" autoClose={3000} />
        </ThemeProvider>
    );
}

export default App;