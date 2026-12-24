import { createOpenRouter } from "@openrouter/ai-sdk-provider";

//connect to OpenRouter LLM provider
export function getLanguageModel(){
    const apikey = process.env.OPENROUTER_API_KEY;

    if(!apikey){
        console.log("openrouter api key is not provided");
    }

    const baseURL = process.env.OPENROUTER_BASE_URL;

    const openrouter = createOpenRouter({apikey, ...(baseURL ? {baseURL} : {})});

    return openrouter(process.env.OPENROUTER_MODEL_NAME)
}