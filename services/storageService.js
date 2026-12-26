import {FileRecord} from "../models/FileRecord.model.js";
import { getMimeType, sanitizeFilenameWithExtension} from "../data/assets.js";

// Read binary file content from MongoDB (data is excluded by default via select: false)

export async function readPrivateFile(fileRecord){
    if(!fileRecord) throw new error("File record is required.");
    if(fileRecord.data && Buffer.isBuffer(fileRecord.data)){
        return fileRecord.data;
    }

    const doc = await FileRecord.findById(fileRecord._id).select("+data");
    if(!doc?.data) throw new Error("File content not found in database.");
    return doc.data;
}

//Delete a file record from MongoDB
export async function deletePrivateFile(fileRecord){
    if(!fileRecord?._id) return;
    await FileRecord.deleteOne({_id: fileRecord._id})
}

//store an upload or bot-generated file Buffer directly in MongoDB
export async function savePrivateFile({pendingFiles, userId, taskId = null, botId = null, originalName,buffer,mimeType,format}){
    if(!buffer || !Buffer.isBuffer(buffer)){
        throw new Error("A valid file buffer is required.")
    }

    const { safeName, format: resolvedFormat } = sanitizeFilenameWithExtension(originalName, format || "txt");

    const file = new FileRecord({
        userId,
        taskId,
        botId,
        originalName: safeName,
        mimeType: mimeType || getMimeType(safeName),
        format: resolvedFormat,
        size: buffer.length,
        data: buffer,
    });
    if (!pendingFiles) return file.save();
    await file.validate();
    pendingFiles.push(file);
    return file;
}