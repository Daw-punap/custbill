import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
    Box, Typography, Paper, Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, Button, Chip, IconButton, Dialog, DialogTitle,
    DialogContent, DialogActions, TextField, MenuItem, Select, FormControl,
    InputLabel, CircularProgress, Alert, AppBar, Toolbar, Tooltip,
    useMediaQuery, Stack, InputAdornment
} from '@mui/material';
import {
    Add, Edit, Delete, ArrowBack, Link as LinkIcon
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import { useNavigate } from 'react-router-dom';


const API_URL = process.env.REACT_APP_API_URL || '/api';

const emptyForm = {
    name: '',
    bandwidth: '',
    rate_method: 'per_mbps',
    rate_value: 330,
    installation_fee: 2000,
    description: '',
    is_active: true,
};

function Packages() {
    const navigate = useNavigate();
    const isMobile = useMediaQuery('(max-width:900px)');
    const [packages, setPackages] = useState([]);
    const [loading, setLoading] = useState(true);
    const [matching, setMatching] = useState(false);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [formData, setFormData] = useState(emptyForm);
    const [saving, setSaving] = useState(false);

    useEffect(() => { fetchPackages(); }, []);

    const fetchPackages = async () => {
        try {
            setLoading(true);
            const token = localStorage.getItem('token');
            const r = await axios.get(`${API_URL}/packages`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            setPackages(r.data.packages || []);
        } catch (e) {
            if (e.response?.status === 401) {
                localStorage.removeItem('token');
                navigate('/login');
            } else {
                toast.error('Failed to load packages');
            }
        } finally {
            setLoading(false);
        }
    };

    const openCreate = () => {
        setEditing(null);
        setFormData(emptyForm);
        setDialogOpen(true);
    };

    const openEdit = (p) => {
        setEditing(p);
        setFormData({
            name: p.name,
            bandwidth: p.bandwidth,
            rate_method: p.rate_method,
            rate_value: p.rate_value,
            installation_fee: p.installation_fee,
            description: p.description || '',
            is_active: p.is_active,
        });
        setDialogOpen(true);
    };

    const handleSave = async () => {
        try {
            setSaving(true);
            const token = localStorage.getItem('token');
            if (editing) {
                await axios.put(`${API_URL}/packages/${editing.id}`, formData,
                    { headers: { Authorization: `Bearer ${token}` } });
                toast.success('Package updated');
            } else {
                await axios.post(`${API_URL}/packages`, formData,
                    { headers: { Authorization: `Bearer ${token}` } });
                toast.success('Package created');
            }
            setDialogOpen(false);
            fetchPackages();
        } catch (e) {
            toast.error(e.response?.data?.error || 'Save failed');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (p) => {
        if (!window.confirm(`Delete package "${p.name}" (${p.bandwidth})?`)) return;
        try {
            const token = localStorage.getItem('token');
            const r = await axios.delete(`${API_URL}/packages/${p.id}`,
                { headers: { Authorization: `Bearer ${token}` } });
            if (r.data.was_in_use_by > 0) {
                toast.warning(`Deleted. ${r.data.was_in_use_by} customer(s) still referenced it.`);
            } else {
                toast.success('Package deleted');
            }
            fetchPackages();
        } catch (e) {
            toast.error(e.response?.data?.error || 'Delete failed');
        }
    };

    const handleMatch = async () => {
        if (!window.confirm('Link customers to packages by matching their package string?')) return;
        try {
            setMatching(true);
            const token = localStorage.getItem('token');
            const r = await axios.post(`${API_URL}/packages/match-customers`, {},
                { headers: { Authorization: `Bearer ${token}` } });
            const d = r.data;
            if (d.unmatched_count > 0) {
                toast.warning(`Matched ${d.matched}. ${d.unmatched_count} unmatched — see console.`);
                console.log('Unmatched customers:', d.unmatched_sample);
            } else {
                toast.success(`Matched ${d.matched} customer(s)`);
            }
        } catch (e) {
            toast.error(e.response?.data?.error || 'Match failed');
        } finally {
            setMatching(false);
        }
    };

    const previewAmount = (p) => {
        if (p.rate_method === 'fixed') return Number(p.rate_value).toFixed(2);
        const m = (p.bandwidth || '').match(/^(\d+)/);
        const mbps = m ? parseInt(m[1], 10) : 0;
        return (mbps * Number(p.rate_value)).toFixed(2);
    };

    return (
        <Box sx={{ minHeight: '100vh', bgcolor: '#f5f7fa' }}>
            <AppBar position="static" elevation={0}
                sx={{
                    background: 'linear-gradient(90deg, #1565c0 0%, #1976d2 100%)',
                    boxShadow: '0 2px 12px rgba(21, 101, 192, 0.25)'
                }}>
                <Toolbar sx={{ gap: 1 }}>
                    <IconButton color="inherit" edge="start" onClick={() => navigate('/')}>
                        <ArrowBack />
                    </IconButton>
                    <Typography variant="h6"
                        sx={{ flexGrow: 1, fontWeight: 600, fontSize: { xs: '1rem', md: '1.25rem' } }}>
                        Package Management
                    </Typography>
                    <Button color="inherit" startIcon={<LinkIcon />} onClick={handleMatch} disabled={matching}
                        sx={{ borderRadius: 2, textTransform: 'none' }}>
                        {isMobile ? 'Link' : (matching ? 'Linking...' : 'Link Customers')}
                    </Button>
                    <Button color="inherit" startIcon={<Add />} onClick={openCreate}
                        sx={{ borderRadius: 2, textTransform: 'none' }}>
                        Add
                    </Button>
                    
                </Toolbar>
            </AppBar>

            <Box sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
                <Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>
                    <Typography variant="body2">
                        <strong>Per-Mbps:</strong> monthly = Mbps × rate (e.g. 5M/5M at Nu. 330 = Nu. 1,650).{' '}
                        <strong>Fixed:</strong> flat monthly rate.
                        <br />
                        <strong>Installation fee</strong> applies only on the first (installation) invoice.
                        <br />
                        <strong>GST (5%)</strong> applies only to the MRC.
                    </Typography>
                </Alert>

                {isMobile ? (
                    <Stack spacing={1.5}>
                        {loading ? (
                            <Box sx={{ textAlign: 'center', py: 6 }}>
                                <CircularProgress />
                            </Box>
                        ) : packages.length === 0 ? (
                            <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
                                <Typography color="textSecondary">No packages yet. Click Add.</Typography>
                            </Paper>
                        ) : (
                            packages.map((p) => (
                                <Paper key={p.id} sx={{ p: 2, borderRadius: 2, border: '1px solid #eaeef2' }}>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                        <Box>
                                            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                                                {p.name}
                                            </Typography>
                                            <Typography variant="caption" color="textSecondary"
                                                sx={{ fontFamily: 'monospace' }}>
                                                {p.bandwidth}
                                            </Typography>
                                        </Box>
                                        <Chip size="small"
                                            label={p.rate_method === 'fixed' ? 'Fixed' : 'Per-Mbps'}
                                            color={p.rate_method === 'fixed' ? 'secondary' : 'primary'} />
                                    </Box>
                                    <Typography variant="body2">
                                        Monthly: <strong>Nu. {previewAmount(p)}</strong>
                                    </Typography>
                                    <Typography variant="body2" sx={{ mb: 1 }}>
                                        Install: <strong>Nu. {Number(p.installation_fee).toFixed(2)}</strong>
                                    </Typography>
                                    <Stack direction="row" spacing={1}>
                                        <Button size="small" variant="outlined" startIcon={<Edit />}
                                            onClick={() => openEdit(p)}
                                            sx={{ flexGrow: 1, textTransform: 'none' }}>
                                            Edit
                                        </Button>
                                        <Button size="small" variant="outlined" color="error" startIcon={<Delete />}
                                            onClick={() => handleDelete(p)}
                                            sx={{ flexGrow: 1, textTransform: 'none' }}>
                                            Delete
                                        </Button>
                                    </Stack>
                                </Paper>
                            ))
                        )}
                    </Stack>
                ) : (
                    <Paper sx={{ borderRadius: 3, overflow: 'hidden', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
                        <TableContainer>
                            <Table>
                                <TableHead>
                                    <TableRow>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Name</TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Bandwidth</TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Method</TableCell>
                                        <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>
                                            Monthly (Nu.)
                                        </TableCell>
                                        <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>
                                            Installation (Nu.)
                                        </TableCell>
                                        <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Status</TableCell>
                                        <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>
                                            Actions
                                        </TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {loading ? (
                                        <TableRow>
                                            <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                                                <CircularProgress />
                                            </TableCell>
                                        </TableRow>
                                    ) : packages.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                                                <Typography color="textSecondary">No packages yet</Typography>
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        packages.map((p) => (
                                            <TableRow key={p.id} hover>
                                                <TableCell sx={{ fontWeight: 500 }}>{p.name}</TableCell>
                                                <TableCell>
                                                    <Chip size="small" variant="outlined" label={p.bandwidth}
                                                        sx={{ fontFamily: 'monospace', fontSize: '0.7rem' }} />
                                                </TableCell>
                                                <TableCell>
                                                    <Chip size="small"
                                                        label={p.rate_method === 'fixed' ? 'Fixed' : 'Per-Mbps'}
                                                        color={p.rate_method === 'fixed' ? 'secondary' : 'primary'} />
                                                </TableCell>
                                                <TableCell align="right" sx={{ fontFamily: 'monospace' }}>
                                                    {previewAmount(p)}
                                                </TableCell>
                                                <TableCell align="right" sx={{ fontFamily: 'monospace' }}>
                                                    {Number(p.installation_fee).toFixed(2)}
                                                </TableCell>
                                                <TableCell>
                                                    <Chip size="small"
                                                        label={p.is_active ? 'Active' : 'Inactive'}
                                                        color={p.is_active ? 'success' : 'default'} />
                                                </TableCell>
                                                <TableCell align="right">
                                                    <Tooltip title="Edit">
                                                        <IconButton size="small" onClick={() => openEdit(p)}>
                                                            <Edit />
                                                        </IconButton>
                                                    </Tooltip>
                                                    <Tooltip title="Delete">
                                                        <IconButton size="small" color="error"
                                                            onClick={() => handleDelete(p)}>
                                                            <Delete />
                                                        </IconButton>
                                                    </Tooltip>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </TableContainer>
                    </Paper>
                )}
            </Box>

            <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)}
                maxWidth="sm" fullWidth fullScreen={isMobile}
                PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3 } }}>
                <DialogTitle sx={{ fontWeight: 600 }}>
                    {editing ? 'Edit Package' : 'New Package'}
                </DialogTitle>
                <DialogContent dividers>
                    <Stack spacing={2} sx={{ mt: 1 }}>
                        <TextField label="Name *" fullWidth value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            helperText='e.g. "5 Mbps Home"' />
                        <TextField label="Bandwidth *" fullWidth value={formData.bandwidth}
                            onChange={(e) => setFormData({ ...formData, bandwidth: e.target.value })}
                            helperText='Must match customer package string. e.g. "5M/5M" or "25M/25M"' />
                        <FormControl fullWidth>
                            <InputLabel>Rate Method</InputLabel>
                            <Select value={formData.rate_method} label="Rate Method"
                                onChange={(e) => setFormData({ ...formData, rate_method: e.target.value })}>
                                <MenuItem value="per_mbps">Per-Mbps (monthly = Mbps × rate)</MenuItem>
                                <MenuItem value="fixed">Fixed (flat monthly rate)</MenuItem>
                            </Select>
                        </FormControl>
                        <TextField
                            label={formData.rate_method === 'fixed' ? 'Monthly Rate (Nu.) *' : 'Rate per Mbps (Nu.) *'}
                            type="number" fullWidth value={formData.rate_value}
                            onChange={(e) => setFormData({ ...formData, rate_value: e.target.value })}
                            InputProps={{ startAdornment: <InputAdornment position="start">Nu.</InputAdornment> }}
                            helperText={formData.rate_method === 'fixed'
                                ? 'Flat amount billed monthly'
                                : 'Multiplied by Mbps extracted from bandwidth'} />
                        <TextField label="Installation Fee (Nu.)" type="number" fullWidth
                            value={formData.installation_fee}
                            onChange={(e) => setFormData({ ...formData, installation_fee: e.target.value })}
                            InputProps={{ startAdornment: <InputAdornment position="start">Nu.</InputAdornment> }}
                            helperText="Applied on the first (installation) invoice only" />
                        <TextField label="Description" fullWidth multiline rows={2}
                            value={formData.description}
                            onChange={(e) => setFormData({ ...formData, description: e.target.value })} />
                    </Stack>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setDialogOpen(false)} disabled={saving}
                        sx={{ textTransform: 'none' }}>
                        Cancel
                    </Button>
                    <Button variant="contained" onClick={handleSave} disabled={saving}
                        startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}>
                        {saving ? 'Saving...' : (editing ? 'Update' : 'Create')}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}

export default Packages;