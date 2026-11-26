import React, { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Box, Paper, TextField, Button, Typography, CircularProgress } from '@mui/material';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

function Login() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await axios.post(`${API_URL}/auth/login`, {
        username,
        password,
      });

      // ✅ Save ALL keys the app expects
    localStorage.setItem('token', res.data.access_token);
    localStorage.setItem('refresh_token', res.data.refresh_token);
    localStorage.setItem('isp_id', res.data.isp_id);
    localStorage.setItem('user_id', res.data.user_id);
    localStorage.setItem('username', res.data.username);
    localStorage.setItem('full_name', res.data.full_name || '');
    localStorage.setItem('role', res.data.role || 'staff');
    localStorage.setItem('company_name', res.data.company_name);
    localStorage.setItem('api_key', res.data.api_key || '');
    localStorage.setItem('subscription_plan', res.data.subscription_plan || 'basic');

      toast.success(`Welcome back, ${res.data.company_name}!`);

      // ✅ Navigate AFTER storing (order matters)
      navigate('/', { replace: true });

    } catch (err) {
      console.error('Login error:', err);
      toast.error(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: '100vh',
        backgroundImage: 'url(/samtse.jpeg)',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
        px: 2,
        py: 4,
        position: 'relative',
        '&::before': {
          content: '""',
          position: 'absolute',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.45)',
          zIndex: 0,
        },
      }}
    >
      <Paper
        elevation={6}
        sx={{
          p: { xs: 3, sm: 4 },
          width: '100%',
          maxWidth: 400,
          borderRadius: 2,
          position: 'relative',
          zIndex: 1,
          backgroundColor: 'rgba(255, 255, 255, 0.97)',
        }}
      >
        {/* Logo placeholder */}
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            mb: 2,
            minHeight: 80,
          }}
        >
          <img
            src="/skd.jpeg"
            alt="Logo"
            style={{
              maxHeight: 80,
              maxWidth: '100%',
              objectFit: 'contain',
            }}
            onError={(e) => {
              // Fallback if logo is missing
              e.target.style.display = 'none';
            }}
          />
        </Box>

        <Typography variant="h5" gutterBottom align="center" sx={{ fontWeight: 600, color: '#1f2937' }}>
          ISP Billing System
        </Typography>
        <Typography variant="body2" align="center" sx={{ mb: 3, color: '#6b7280' }}>
          Login to your account
        </Typography>

        <form onSubmit={handleLogin}>
          <TextField
            label="Username"
            fullWidth
            margin="normal"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
          <TextField
            label="Password"
            type="password"
            fullWidth
            margin="normal"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <Button
            type="submit"
            variant="contained"
            fullWidth
            sx={{
              mt: 3,
              py: 1.2,
              backgroundColor: '#1976d2',
              '&:hover': {
                backgroundColor: '#1565c0',
              },
              textTransform: 'none',
              fontSize: '1rem',
              fontWeight: 600,
            }}
            disabled={loading}
            startIcon={loading ? <CircularProgress size={20} color="inherit" /> : null}
          >
            {loading ? 'Logging in...' : 'Login'}
          </Button>
        </form>

        <Typography variant="body2" sx={{ mt: 2, textAlign: 'center', color: '#6b7280' }}>
          Don't have an account?{' '}
          <a href="/register" style={{ color: '#1976d2', fontWeight: 600, textDecoration: 'none' }}>
            Register
          </a>
        </Typography>
      </Paper>
    </Box>
  );
}

export default Login;