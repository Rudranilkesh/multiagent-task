import { paginate } from "../middleware/requests.js";
import { FileRecord } from "../models/FileRecord.model.js";
import { deletePrivateFile, readPrivateFile } from "../services/storageService.js";
import { buildContentDisposition } from "../data/assets.js";

//list all files and reports for the current user
export async function listFiles(req, res){
    const filter = {userId: req.user._id};
    if (req.list.format !== "all") filter.format = req.list.format.toLowerCase();
    const { items, pagination } = await paginate(req, FileRecord, filter, ["originalName"],
        "-data", [["taskId", "title"], ["botId", "name"]]);
    res.json({ files: items, pagination });
}

//download or preview a saved file by ID
export async function downloadFile(req, res){
    const fileRecord = await FileRecord.findOne({_id: req.params.id, userId: req.user._id});
    if(!fileRecord) return res.status(404).json({error: "File not found."});

    const buffer = await readPrivateFile(fileRecord);
    const inline = req.query?.inline === "1";
    const downloadName = fileRecord.originalName || `file.${fileRecord.format || "text"}`;

    res.set({
        "Content-Type": fileRecord.mimeType || "application/octet-stream",
        "content-Length": buffer.length,
        "Content-Disposition": buildContentDisposition(downloadName, inline),
        "x-Content-Type-Options": "nosniff",
    })
    res.send(buffer);
}

// delete a saved file by ID

export async function deleteFile(req, res){
    const fileRecord = await FileRecord.findOne({_id: req.params.id, userId: req.user._id });
    if(!fileRecord) return res.status(404).json({ error: "File not found."});
    await deletePrivateFile(fileRecord)
    res.json({ok: true})
}