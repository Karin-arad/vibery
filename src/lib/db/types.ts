
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "app_opens": {
                  Row: {
                    "app_id": string,"day": string,"visitor_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_id": string,"day": string,"visitor_hash": string
                  }
                  Update: {
                    "app_id"?: string,"day"?: string,"visitor_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_opens_app_id_fkey"
      columns: ["app_id"]
isOneToOne: false
      referencedRelation: "app_stats"
      referencedColumns: ["app_id"]
    },{
      foreignKeyName: "app_opens_app_id_fkey"
      columns: ["app_id"]
isOneToOne: false
      referencedRelation: "apps"
      referencedColumns: ["id"]
    }
                  ]
                },"app_screenshots": {
                  Row: {
                    "app_id": string,"id": string,"path": string,"position": number
                  }
                  ComputedFields: never
                  Insert: {
                    "app_id": string,"id"?: string,"path": string,"position"?: number
                  }
                  Update: {
                    "app_id"?: string,"id"?: string,"path"?: string,"position"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_screenshots_app_id_fkey"
      columns: ["app_id"]
isOneToOne: false
      referencedRelation: "app_stats"
      referencedColumns: ["app_id"]
    },{
      foreignKeyName: "app_screenshots_app_id_fkey"
      columns: ["app_id"]
isOneToOne: false
      referencedRelation: "apps"
      referencedColumns: ["id"]
    }
                  ]
                },"app_translations": {
                  Row: {
                    "app_id": string,"description": string,"locale": string,"name": string,"tagline": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_id": string,"description"?: string,"locale": string,"name": string,"tagline": string
                  }
                  Update: {
                    "app_id"?: string,"description"?: string,"locale"?: string,"name"?: string,"tagline"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_translations_app_id_fkey"
      columns: ["app_id"]
isOneToOne: false
      referencedRelation: "app_stats"
      referencedColumns: ["app_id"]
    },{
      foreignKeyName: "app_translations_app_id_fkey"
      columns: ["app_id"]
isOneToOne: false
      referencedRelation: "apps"
      referencedColumns: ["id"]
    }
                  ]
                },"apps": {
                  Row: {
                    "app_languages": (string)[],"app_url": string,"category": string,"content_lang": string,"created_at": string,"description": string,"icon_path": string | null,"id": string,"is_promoted": boolean,"is_pwa": boolean,"name": string,"owner_id": string,"payment_url": string | null,"price_text": string | null,"price_type": string,"search": unknown,"slug": string,"source_url": string | null,"status": string,"tagline": string,"tags": (string)[],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_languages"?: (string)[],"app_url": string,"category": string,"content_lang": string,"created_at"?: string,"description"?: string,"icon_path"?: string | null,"id"?: string,"is_promoted"?: boolean,"is_pwa"?: boolean,"name": string,"owner_id": string,"payment_url"?: string | null,"price_text"?: string | null,"price_type": string,"search"?: never,"slug": string,"source_url"?: string | null,"status"?: string,"tagline": string,"tags"?: (string)[],"updated_at"?: string
                  }
                  Update: {
                    "app_languages"?: (string)[],"app_url"?: string,"category"?: string,"content_lang"?: string,"created_at"?: string,"description"?: string,"icon_path"?: string | null,"id"?: string,"is_promoted"?: boolean,"is_pwa"?: boolean,"name"?: string,"owner_id"?: string,"payment_url"?: string | null,"price_text"?: string | null,"price_type"?: string,"search"?: never,"slug"?: string,"source_url"?: string | null,"status"?: string,"tagline"?: string,"tags"?: (string)[],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "apps_category_fkey"
      columns: ["category"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "apps_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "label_en": string,"label_he": string,"slug": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "label_en": string,"label_he": string,"slug": string,"sort"?: number
                  }
                  Update: {
                    "label_en"?: string,"label_he"?: string,"slug"?: string,"sort"?: number
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"bio": string | null,"created_at": string,"display_name": string,"id": string,"links": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"display_name"?: string,"id": string,"links"?: NonNullable<Json>
                  }
                  Update: {
                    "avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"display_name"?: string,"id"?: string,"links"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "app_stats": {
                  Row: {
                    "app_id": string,"opens_total": number | null,"visitors_30d": number | null
                  }
                  ComputedFields: never
                  Insert: {
                           "app_id"?: string | null,"opens_total"?: never,"visitors_30d"?: never
                         }
                        Update: {
                           "app_id"?: string | null,"opens_total"?: never,"visitors_30d"?: never
                         }
                        Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "app_opens_total":
{ Args: { "p_slug": string }; Returns: number
                           },
"my_app_stats":
{ Args: Record<PropertyKey, never>; Returns: {
              "app_id": string,"opens_30d": number,"opens_total": number
            }[]
                           },
"search_apps":
{ Args: { "p_category"?: string,"p_lang"?: string,"p_locale"?: string,"p_owner"?: string,"p_page"?: number,"p_price"?: string,"p_q"?: string,"p_sort"?: string }; Returns: {
              "category": string,"content_lang": string,"created_at": string,"icon_path": string,"name": string,"opens_total": number,"owner_id": string,"owner_name": string,"price_text": string,"price_type": string,"slug": string,"tagline": string,"total_count": number
            }[]
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
