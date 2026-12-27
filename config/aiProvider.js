import { createOpenRouter } from "@openrouter/ai-sdk-provider";

//connect to OpenRouter LLM provider
export function getLanguageModel(){
    const apikey = process.env.OPENROUTER_API_KEY;

    if(!apikey){
        console.log("openrouter api key is not provided");
    }

    const baseURL = process.env.OPENROUTER_BASE_URL;

    const openrouter = createOpenRouter({apiKey: apikey, ...(baseURL ? {baseURL} : {})});

    const modelId = process.env.OPENROUTER_MODEL_NAME?.trim().replace(/;$/, "").trim()
        .replace(/^(['"])(.+)\1$/, "$2");
    if (!modelId) throw new Error("OPENROUTER_MODEL_NAME is required.");
    return openrouter(modelId);
}

//Connect to openRouter image generation model
export function getImageModel(){
    const apiKey = process.env.OPENROUTER_API_KEY;

    if(!apiKey){
        console.log("OPENROUTER_API_KEY Not Provided");
    }

    const baseURL = process.env.OPENROUTER_BASE_URL;
    const openrouter = createOpenRouter({apiKey, ...(baseURL ? {baseURL} : {})});
    return openrouter.imageModel(process.env.OPENROUTER_IMAGE_MODEL)
}
