import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
    Box, Typography, Paper, Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, Button, Chip, IconButton, Dialog, DialogTitle,
    DialogContent, DialogActions, TextField, MenuItem, Select, FormControl,
    InputLabel, CircularProgress, AppBar, Toolbar, Tooltip, Stack,
    useMediaQuery, Alert, FormControlLabel, Switch,
} from '@mui/material';
import {
    ArrowBack, Add, Edit, Delete, LockReset,
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import { useNavigate } from 'react-router-dom';

const API_URL = process.env.REACT_APP_API_URL || '/api';

const ROLE_COLORS = {
    owner: 'primary',
    admin: 'secondary',
    staff: 'default',
};

function Users() {
    const navigate = useNavigate();
    const isMobile = useMediaQuery('(max-width:900px)');

    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const currentRole = localStorage.getItem('role') || 'staff';
    const currentUserId = Number(localStorage.getItem('user_id')) || null;

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({
        username: '', password: '', email: '', full_name: '',
        role: 'staff', is_active: true,
    });
    const [formErrors, setFormErrors] = useState({});

    const [resetOpen, setResetOpen] = useState(false);
    const [resetUser, setResetUser] = useState(null);
    const [resetPassword, setResetPassword] = useState('');
    const [resetSaving, setResetSaving] = useState(false);

    useEffect(() => { fetchUsers(); /* eslint-disable-next-line */ }, []);

    const fetchUsers = async () => {
        try {
            setLoading(true);
            const token = localStorage.getItem('token');
            const r = await axios.get(`${API_URL}/users`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setUsers(r.data.users || []);
        } catch (e) {
            if (e.response?.status === 401) {
                localStorage.removeItem('token');
                navigate('/login');
            } else {
                toast.error(e.response?.data?.error || 'Failed to load users');
            }
        } finally {
            setLoading(false);
        }
    };

    const openCreateDialog = () => {
        setEditing(null);
        setForm({ username: '', password: '', email: '', full_name: '', role: 'staff', is_active: true });
        setFormErrors({});
        setDialogOpen(true);
    };

    const openEditDialog = (u) => {
        setEditing(u);
        setForm({
            username: u.username,
            password: '',
            email: u.email || '',
            full_name: u.full_name || '',
            role: u.role,
            is_active: u.is_active,
        });
        setFormErrors({});
        setDialogOpen(true);
    };

    const validate = () => {
        const errors = {};
        if (!form.username.trim()) errors.username = 'Username is required';
        if (!editing) {
            if (!form.password) errors.password = 'Password is required';
            else if (form.password.length < 8) errors.password = 'Min 8 characters';
            else if (!/[a-zA-Z]/.test(form.password)) errors.password = 'Must contain a letter';
            else if (!/\d/.test(form.password)) errors.password = 'Must contain a digit';
        }
        setFormErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleSave = async () => {
        if (!validate()) return;
        try {
            setSaving(true);
            const token = localStorage.getItem('token');

            if (editing) {
                await axios.put(`${API_URL}/users/${editing.id}`, {
                    username: form.username.trim(),
                    email: form.email.trim() || null,
                    full_name: form.full_name.trim() || null,
                    role: form.role,
                    is_active: form.is_active,
                }, { headers: { Authorization: `Bearer ${token}` } });
                toast.success('User updated');
            } else {
                await axios.post(`${API_URL}/users`, {
                    username: form.username.trim(),
                    password: form.password,
                    email: form.email.trim() || null,
                    full_name: form.full_name.trim() || null,
                    role: form.role,
                }, { headers: { Authorization: `Bearer ${token}` } });
                toast.success('User created');
            }

            setDialogOpen(false);
            fetchUsers();
        } catch (e) {
            toast.error(e.response?.data?.error || 'Save failed');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (u) => {
        if (!window.confirm(`Delete user "${u.username}"?\n\nThis cannot be undone.`)) return;
        try {
            const token = localStorage.getItem('token');
            await axios.delete(`${API_URL}/users/${u.id}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            toast.success('User deleted');
            fetchUsers();
        } catch (e) {
            toast.error(e.response?.data?.error || 'Delete failed');
        }
    };

    const openResetDialog = (u) => {
        setResetUser(u);
        setResetPassword('');
        setResetOpen(true);
    };

    const handleResetPassword = async () => {
        if (!resetUser) return;
        if (resetPassword.length < 8) {
            toast.error('Password must be at least 8 characters');
            return;
        }
        try {
            setResetSaving(true);
            const token = localStorage.getItem('token');
            await axios.post(
                `${API_URL}/users/${resetUser.id}/reset-password`,
                { new_password: resetPassword },
                { headers: { Authorization: `Bearer ${token}` } },
            );
            toast.success(`Password reset for ${resetUser.username}`);
            setResetOpen(false);
            setResetUser(null);
        } catch (e) {
            toast.error(e.response?.data?.error || 'Reset failed');
        } finally {
            setResetSaving(false);
        }
    };

    const canManage = currentRole === 'owner' || currentRole === 'admin';

    return (
        <Box sx={{ minHeight: '100vh', bgcolor: '#f5f7fa' }}>
            <AppBar position="static" elevation={0}
                sx={{
                    background: 'linear-gradient(90deg, #1565c0 0%, #1976d2 100%)',
                    boxShadow: '0 2px 12px rgba(21, 101, 192, 0.25)',
                }}>
                <Toolbar sx={{ gap: 1 }}>
                    <IconButton color="inherit" edge="start" onClick={() => navigate('/')}>
                        <ArrowBack />
                    </IconButton>
                    <Typography variant="h6"
                        sx={{ flexGrow: 1, fontWeight: 600, fontSize: { xs: '1rem', md: '1.25rem' } }}>
                        Users
                    </Typography>
                    {canManage && (
                        <Button color="inherit" startIcon={<Add />} onClick={openCreateDialog}
                            sx={{ borderRadius: 2, textTransform: 'none' }}>
                            {isMobile ? '' : 'Add User'}
                        </Button>
                    )}
                </Toolbar>
            </AppBar>

            <Box sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
                {!canManage && (
                    <Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>
                        Only owners and admins can manage users.
                    </Alert>
                )}

                <Typography variant="h5" sx={{ fontWeight: 700, mb: 1, color: '#1a237e' }}>
                    Manage Users
                </Typography>
                <Typography variant="body2" color="textSecondary" sx={{ mb: 3 }}>
                    Add staff accounts, assign roles, and reset passwords.
                </Typography>

                <Paper sx={{ borderRadius: 3, overflow: 'hidden' }}>
                    <TableContainer>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Username</TableCell>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Name</TableCell>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Email</TableCell>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Role</TableCell>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Status</TableCell>
                                    <TableCell sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Last Login</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#eef2f7' }}>Actions</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {loading ? (
                                    <TableRow>
                                        <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                                            <CircularProgress />
                                        </TableCell>
                                    </TableRow>
                                ) : users.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                                            <Typography color="textSecondary">No users yet</Typography>
                                        </TableCell>
                                    </TableRow>
                                ) : users.map((u) => (
                                    <TableRow key={u.id} hover>
                                        <TableCell sx={{ fontWeight: 500 }}>
                                            {u.username}
                                            {u.id === currentUserId && (
                                                <Chip size="small" label="you" sx={{ ml: 1 }} />
                                            )}
                                        </TableCell>
                                        <TableCell>{u.full_name || '—'}</TableCell>
                                        <TableCell>{u.email || '—'}</TableCell>
                                        <TableCell>
                                            <Chip size="small" label={u.role.toUpperCase()}
                                                color={ROLE_COLORS[u.role] || 'default'}
                                                sx={{ fontWeight: 600, fontSize: '0.7rem' }} />
                                        </TableCell>
                                        <TableCell>
                                            {u.is_active
                                                ? <Chip size="small" color="success" label="Active" />
                                                : <Chip size="small" color="default" label="Disabled" />}
                                        </TableCell>
                                        <TableCell sx={{ fontSize: '0.75rem', color: '#777' }}>
                                            {u.last_login
                                                ? new Date(u.last_login).toLocaleString()
                                                : '—'}
                                        </TableCell>
                                        <TableCell align="right">
                                            {canManage && (
                                                <>
                                                    <Tooltip title="Edit">
                                                        <IconButton size="small" onClick={() => openEditDialog(u)}>
                                                            <Edit fontSize="small" />
                                                        </IconButton>
                                                    </Tooltip>
                                                    <Tooltip title="Reset password">
                                                        <IconButton size="small" onClick={() => openResetDialog(u)}>
                                                            <LockReset fontSize="small" />
                                                        </IconButton>
                                                    </Tooltip>
                                                    <Tooltip title={u.id === currentUserId ? 'You cannot delete yourself' : 'Delete'}>
                                                        <span>
                                                            <IconButton size="small" color="error"
                                                                disabled={u.id === currentUserId}
                                                                onClick={() => handleDelete(u)}>
                                                                <Delete fontSize="small" />
                                                            </IconButton>
                                                        </span>
                                                    </Tooltip>
                                                </>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                </Paper>
            </Box>

            <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)}
                maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
                <DialogTitle sx={{ fontWeight: 600 }}>
                    {editing ? 'Edit User' : 'New User'}
                </DialogTitle>
                <DialogContent dividers>
                    <Stack spacing={2} sx={{ mt: 1 }}>
                        <TextField label="Username" fullWidth required
                            value={form.username}
                            onChange={(e) => setForm({ ...form, username: e.target.value })}
                            error={!!formErrors.username}
                            helperText={formErrors.username} />

                        {!editing && (
                            <TextField label="Password" type="password" fullWidth required
                                value={form.password}
                                onChange={(e) => setForm({ ...form, password: e.target.value })}
                                error={!!formErrors.password}
                                helperText={formErrors.password || 'Min 8 chars, 1 letter + 1 digit'} />
                        )}

                        <TextField label="Full Name" fullWidth
                            value={form.full_name}
                            onChange={(e) => setForm({ ...form, full_name: e.target.value })} />

                        <TextField label="Email" type="email" fullWidth
                            value={form.email}
                            onChange={(e) => setForm({ ...form, email: e.target.value })} />

                        <FormControl fullWidth>
                            <InputLabel>Role</InputLabel>
                            <Select label="Role" value={form.role}
                                onChange={(e) => setForm({ ...form, role: e.target.value })}>
                                <MenuItem value="staff">Staff</MenuItem>
                                <MenuItem value="admin">Admin</MenuItem>
                                {currentRole === 'owner' && (
                                    <MenuItem value="owner">Owner</MenuItem>
                                )}
                            </Select>
                        </FormControl>

                        {editing && (
                            <FormControlLabel
                                control={
                                    <Switch
                                        checked={form.is_active}
                                        onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                                        disabled={editing.id === currentUserId}
                                    />
                                }
                                label={form.is_active ? 'Active' : 'Disabled'}
                            />
                        )}
                    </Stack>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setDialogOpen(false)} disabled={saving}
                        sx={{ textTransform: 'none' }}>Cancel</Button>
                    <Button variant="contained" onClick={handleSave} disabled={saving}
                        startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}>
                        {saving ? 'Saving...' : editing ? 'Update' : 'Create'}
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog open={resetOpen} onClose={() => !resetSaving && setResetOpen(false)}
                maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
                <DialogTitle sx={{ fontWeight: 600 }}>
                    Reset Password — {resetUser?.username}
                </DialogTitle>
                <DialogContent dividers>
                    <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
                        The user will be able to log in with this new password immediately.
                    </Alert>
                    <TextField label="New Password" type="password" fullWidth
                        value={resetPassword}
                        onChange={(e) => setResetPassword(e.target.value)}
                        helperText="Min 8 chars, 1 letter + 1 digit"
                        autoFocus />
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setResetOpen(false)} disabled={resetSaving}
                        sx={{ textTransform: 'none' }}>Cancel</Button>
                    <Button variant="contained" color="warning" onClick={handleResetPassword}
                        disabled={resetSaving}
                        startIcon={resetSaving ? <CircularProgress size={16} color="inherit" /> : <LockReset />}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}>
                        {resetSaving ? 'Resetting...' : 'Reset Password'}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}

export default Users;