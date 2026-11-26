import React, { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
    Box, Paper, TextField, Button, Typography, CircularProgress,
    AppBar, Toolbar, IconButton, Stack,
} from '@mui/material';
import { ArrowBack } from '@mui/icons-material';

const API_URL = process.env.REACT_APP_API_URL || '/api';

function ChangePassword() {
    const navigate = useNavigate();
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [confirm, setConfirm] = useState('');
    const [saving, setSaving] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (next !== confirm) {
            toast.error('New passwords do not match');
            return;
        }
        if (next.length < 8) {
            toast.error('Password must be at least 8 characters');
            return;
        }
        try {
            setSaving(true);
            const token = localStorage.getItem('token');
            await axios.post(`${API_URL}/auth/change-password`, {
                current_password: current,
                new_password: next,
            }, { headers: { Authorization: `Bearer ${token}` } });
            toast.success('Password changed');
            setCurrent(''); setNext(''); setConfirm('');
            setTimeout(() => navigate('/'), 800);
        } catch (err) {
            toast.error(err.response?.data?.error || 'Change failed');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Box sx={{ minHeight: '100vh', bgcolor: '#f5f7fa' }}>
            <AppBar position="static" elevation={0}
                sx={{ background: 'linear-gradient(90deg, #1565c0 0%, #1976d2 100%)' }}>
                <Toolbar sx={{ gap: 1 }}>
                    <IconButton color="inherit" edge="start" onClick={() => navigate('/')}>
                        <ArrowBack />
                    </IconButton>
                    <Typography variant="h6" sx={{ fontWeight: 600, flexGrow: 1 }}>
                        Change Password
                    </Typography>
                </Toolbar>
            </AppBar>

            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 6, px: 2 }}>
                <Paper sx={{ p: 4, width: 460, borderRadius: 3 }}>
                    <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>
                        Update your password
                    </Typography>
                    <form onSubmit={handleSubmit}>
                        <Stack spacing={2}>
                            <TextField label="Current Password" type="password" fullWidth required
                                value={current} onChange={(e) => setCurrent(e.target.value)} />
                            <TextField label="New Password" type="password" fullWidth required
                                value={next} onChange={(e) => setNext(e.target.value)}
                                helperText="Min 8 chars, 1 letter + 1 digit" />
                            <TextField label="Confirm New Password" type="password" fullWidth required
                                value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                            <Button type="submit" variant="contained" disabled={saving}
                                startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
                                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, mt: 1 }}>
                                {saving ? 'Saving...' : 'Change Password'}
                            </Button>
                        </Stack>
                    </form>
                </Paper>
            </Box>
        </Box>
    );
}

export default ChangePassword;