export function me(req, res) {
    const { _id, name, email, createdAt } = req.user;
    res.json({ user: { id: _id, role: req.role, name, email, createdAt } });
}
